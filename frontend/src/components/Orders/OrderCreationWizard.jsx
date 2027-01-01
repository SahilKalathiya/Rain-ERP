import React, { useState, useMemo, useEffect } from 'react';
import {
  initialCustomers,
  initialSizeSeries,
  getStoredData,
  setStoredData,
  getStoredColorsMaster,
  setStoredColorsMaster,
  getStoredArticlesMaster,
  setStoredArticlesMaster
} from '../../data/salesOrderData';
import { initialFabrics as procurementFabrics } from '../../data/procurementData';
import ArticleMasterView from '../Masters/ArticleMasterView';
import CustomerMasterView from '../Masters/CustomerMasterView';
import FabricMasterView from '../Procurement/FabricMasterView';
import AddColorModal from '../Procurement/AddColorModal';
import ManageableSelect from '../common/ManageableSelect';
import SpellCheckInput from '../common/SpellCheckInput';
import { STANDARD_VENDOR_TYPES } from '../../utils/vendorUtils';
import { markDirty, clearDirty, clearAllDirty, registerSaveHandler } from '../../utils/unsavedChanges';

// Clean and normalize color palette, removing duplicates and ensuring seasonal metadata
export const deduplicateColors = (list) => {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];

  list.forEach((col, idx) => {
    if (!col || !col.name) return;
    const rawName = col.name.trim();
    const norm = rawName.toLowerCase();
    if (seen.has(norm)) return;
    seen.add(norm);

    const quarterTag = col.quarterTag || col.quarter || 'All Season';
    const isTrending = Boolean(col.isTrending);

    result.push({
      id: col.id || `COL-${String(idx + 1).padStart(3, '0')}`,
      name: rawName,
      hex: col.hex || col.hexCode || '#333333',
      hexCode: col.hex || col.hexCode || '#333333',
      pantone: (col.pantone || col.pantoneCode || '').trim(),
      category: col.category || 'Primary',
      quarterTag,
      isTrending,
      active: col.active !== false
    });
  });

  return result;
};

// Returns normalized quarter category: 'Q1', 'Q2', 'Q3', 'Q4', or 'ALL_SEASON'
export const getColorQuarterTag = (col) => {
  const raw = (col?.quarterTag || col?.quarter_tag || col?.quarter || '').trim().toUpperCase();
  if (raw === 'Q1' || raw === 'Q2' || raw === 'Q3' || raw === 'Q4') {
    return raw;
  }
  return 'ALL_SEASON';
};

// Synchronize articles directly from Article Master (erp_articles_v1 / initialArticles)
export const loadSyncedArticles = () => {
  const source = getStoredArticlesMaster();
  return (Array.isArray(source) ? source : []).filter(a => a.active !== false).map((a, idx) => ({
    id: a.id || `ART-${idx + 1}`,
    name: a.name,
    emoji: a.icon || a.emoji || '👕',
    icon: a.icon || a.emoji || '👕',
    articleType: a.articleType || '',
    sortOrder: Number(a.sortOrder) || (idx + 1),
    active: a.active !== false,
    description: a.description || ''
  }));
};

const isMtsLengthArticle = (mArt) => {
  if (!mArt) return false;
  const icon = (mArt.icon || mArt.emoji || '').trim();
  return icon === '🧣' || icon === '🎀' || mArt.articleType === 'Dupatta';
};

// Prohibit dummy/fallback fabric names from ever showing up
const DUMMY_FABRIC_NAMES = ['suh cotton', '100/100 mulmul', '2.40/20s cf', '600s cambryc'];

export const filterRealFabrics = (list) => {
  if (!Array.isArray(list)) return [];
  return list.filter(f => {
    const q = (f?.qualityName || f?.quality || f?.name || '').toLowerCase().trim();
    return q && !DUMMY_FABRIC_NAMES.includes(q);
  });
};

// Helper to capitalize the first character of each word (Title Case)
export const autoCapitalizeWords = (str) => {
  if (!str) return '';
  return str.replace(/\b\w/g, (char) => char.toUpperCase());
};
export const capitalizeWords = autoCapitalizeWords;

const COLOUR_DOT_MAP = {
  red: '#f43f5e',
  blue: '#3b82f6',
  'navy blue': '#1e1b4b',
  'navye blue': '#1e1b4b',
  green: '#10b981',
  yellow: '#facc15',
  black: '#0f172a',
  white: '#ffffff',
  maroon: '#991b1b',
  mustard: '#ca8a04',
  pink: '#ec4899'
};

const getColourDot = (name, masterColors = []) => {
  const key = String(name || '').trim().toLowerCase();
  const masterMatch = masterColors.find(c => (c.name || '').trim().toLowerCase() === key);
  if (masterMatch?.hex) return masterMatch.hex;
  return COLOUR_DOT_MAP[key] || '#6366f1';
};

const createDefaultColourConfig = () => ({
  articles: [],
  differentSizesPerArticle: false,
  sizeCategory: '',
  sizes: [],
  perArticleSizes: {},
  mode: 'ratio',
  ratioStr: '',
  ratioSets: '',
  manualMatrix: {},
  isSaved: false
});

const generateOrderId = () => {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `RD-${yy}${mm}-${rand}`;
};

export default function OrderCreationWizard({ onSaveOrder, onCancel, editingOrder = null }) {
  const [masterCustomers, setMasterCustomers] = useState(() => {
    const stored = getStoredData('erp_customers_v1', null);
    return Array.isArray(stored) && stored.length > 0 ? stored : (initialCustomers || []);
  });

  const [newCustomerModal, setNewCustomerModal] = useState({
    open: false,
    buyerId: null
  });

  useEffect(() => {
    const syncCustomers = () => {
      const stored = getStoredData('erp_customers_v1', null);
      if (Array.isArray(stored) && stored.length > 0) setMasterCustomers(stored);
    };
    window.addEventListener('storage', syncCustomers);
    window.addEventListener('erp_customers_updated', syncCustomers);
    return () => {
      window.removeEventListener('storage', syncCustomers);
      window.removeEventListener('erp_customers_updated', syncCustomers);
    };
  }, []);

  const [masterColors, setMasterColors] = useState(() => deduplicateColors(getStoredColorsMaster()));
  const [masterArticles, setMasterArticles] = useState(() => loadSyncedArticles());

  const [sizeSeriesTick, setSizeSeriesTick] = useState(0);

  useEffect(() => {
    const bump = () => setSizeSeriesTick(t => t + 1);
    window.addEventListener('storage', bump);
    window.addEventListener('erp_data_updated', bump);
    return () => {
      window.removeEventListener('storage', bump);
      window.removeEventListener('erp_data_updated', bump);
    };
  }, []);

  const sizeCategoriesMap = useMemo(() => {
    const stored = getStoredData('erp_size_series_v1', null);
    const rawList = Array.isArray(stored) ? stored : (Array.isArray(initialSizeSeries) ? initialSizeSeries : []);
    const activeList = rawList.filter(s => s && s.active !== false);
    const map = {};
    activeList.forEach(s => {
      const name = (s.name || s.alias || '').trim();
      const sizes = Array.isArray(s.sizes) && s.sizes.length > 0
        ? s.sizes
        : (Array.isArray(s.sizeRecords) ? s.sizeRecords.map(r => r.sizeName).filter(Boolean) : []);
      if (name && sizes.length > 0) {
        map[name] = sizes;
      }
    });
    return map;
  }, [sizeSeriesTick]);

  const defaultSizeCategory = useMemo(() => Object.keys(sizeCategoriesMap)[0] || '', [sizeCategoriesMap]);
  const defaultSizes = useMemo(() => {
    const list = sizeCategoriesMap[defaultSizeCategory] || [];
    return list.slice(0, Math.min(4, list.length));
  }, [sizeCategoriesMap, defaultSizeCategory]);

  // Order Info State
  const [orderInfo, setOrderInfo] = useState(() => ({
    orderId: editingOrder?.id || generateOrderId(),
    styleName: editingOrder?.styleName || '',
    orderDate: editingOrder?.orderDate || new Date().toISOString().split('T')[0],
    expectedDelivery: editingOrder?.expectedDelivery || '',
    priority: editingOrder?.priority || 'Normal'
  }));

  // Buyers & Colour Configs State (matching HTML intake workflow)
  const [buyers, setBuyers] = useState(() => {
    if (editingOrder && Array.isArray(editingOrder.customerOrders) && editingOrder.customerOrders.length > 0) {
      const seenIds = new Set();
      return editingOrder.customerOrders.map((co, idx) => {
        let baseId = co.wizardBuyerId || co.customerId || `b-edit-${idx + 1}`;
        if (seenIds.has(baseId)) baseId = `${baseId}-${idx + 1}`;
        seenIds.add(baseId);
        return {
          id: baseId,
          name: co.customerName || '',
          colours: Array.isArray(co.selectedColors) && co.selectedColors.length > 0 ? [...co.selectedColors] : []
        };
      });
    }
    return [{ id: 'b-1', name: '', colours: [] }];
  });

  const [configs, setConfigs] = useState(() => {
    if (editingOrder && Array.isArray(editingOrder.customerOrders) && editingOrder.customerOrders.length > 0) {
      const wc = editingOrder.wizardConfigs ? JSON.parse(JSON.stringify(editingOrder.wizardConfigs)) : null;
      const wcValues = wc ? Object.values(wc) : [];
      const map = {};
      const seenIds = new Set();

      editingOrder.customerOrders.forEach((co, idx) => {
        let bId = co.wizardBuyerId || co.customerId || `b-edit-${idx + 1}`;
        if (seenIds.has(bId)) bId = `${bId}-${idx + 1}`;
        seenIds.add(bId);
        // 1. Try exact key match in wizardConfigs, or fallback by wizardBuyerId/customerId/index/color match
        let matchedWc = wc ? (wc[bId] || (co.wizardBuyerId && wc[co.wizardBuyerId]) || (co.customerId && wc[co.customerId])) : null;
        if (!matchedWc && wcValues.length > 0) {
          matchedWc = wcValues[idx] || wcValues.find(entry =>
            entry && (co.selectedColors || []).some(c => entry[c])
          );
        }

        if (matchedWc && Object.keys(matchedWc).length > 0) {
          map[bId] = matchedWc;
          return;
        }

        // 2. Fallback: reconstruct from co.sizeConfigs
        map[bId] = {};
        (co.selectedColors || []).forEach(col => {
          const cfg = createDefaultColourConfig();
          cfg.mode = 'manual';
          const artSet = new Set();
          const sizeSet = new Set();
          Object.entries(co.sizeConfigs || {}).forEach(([k, val]) => {
            if (k.toLowerCase().endsWith(`_${col.toLowerCase()}`)) {
              const artPrefix = k.slice(0, k.length - col.length - 1);
              const matchedArt = (editingOrder.articles || []).find(a => a.id === artPrefix || a.name === artPrefix);
              const artName = matchedArt?.name || artPrefix;
              artSet.add(artName);
              cfg.manualMatrix[artName] = {};
              const scList = Array.isArray(val?.seriesConfigs) ? val.seriesConfigs : [{ sizeQtys: val?.sizeQtys || {} }];
              scList.forEach(sc => {
                Object.entries(sc.sizeQtys || {}).forEach(([sz, q]) => {
                  sizeSet.add(sz);
                  cfg.manualMatrix[artName][sz] = (cfg.manualMatrix[artName][sz] || 0) + (parseInt(q, 10) || 0);
                });
              });
            }
          });
          cfg.articles = Array.from(artSet);
          if (sizeSet.size > 0) cfg.sizes = Array.from(sizeSet);
          map[bId][col] = cfg;
        });
      });
      return map;
    }
    if (editingOrder && editingOrder.wizardConfigs) {
      return JSON.parse(JSON.stringify(editingOrder.wizardConfigs));
    }
    return {};
  });

  const [customArticles, setCustomArticles] = useState([]);
  const [customColours, setCustomColours] = useState([]);
  const [buyerCountInput, setBuyerCountInput] = useState(() => {
    if (editingOrder && Array.isArray(editingOrder.customerOrders) && editingOrder.customerOrders.length > 0) {
      return String(editingOrder.customerOrders.length);
    }
    return '1';
  });
  const [colourCountInputs, setColourCountInputs] = useState({});
  const [customArticleInputs, setCustomArticleInputs] = useState({});
  const [customColourInputs, setCustomColourInputs] = useState({});
  const [openColourSlotDropdown, setOpenColourSlotDropdown] = useState(null);
  const [expandedFinalColours, setExpandedFinalColours] = useState({});
  const [allSavedConsolidated, setAllSavedConsolidated] = useState(() => {
    if (!editingOrder || !Array.isArray(buyers) || buyers.length === 0) return false;
    let totalBoxes = 0;
    for (const b of buyers) {
      const cols = (b.colours || []).filter(c => c && c.trim());
      if (cols.length === 0) return false;
      for (const col of cols) {
        totalBoxes++;
        if (!configs?.[b.id]?.[col]?.isSaved) return false;
      }
    }
    return totalBoxes > 0;
  });
  const [editingTarget, setEditingTarget] = useState(null);
  const [toastMsg, setToastMsg] = useState('');
  const [articleModalTarget, setArticleModalTarget] = useState(null);
  const [colorModalTarget, setColorModalTarget] = useState(null);
  const [colourSlotSearch, setColourSlotSearch] = useState('');

  const [masterFabricsList, setMasterFabricsList] = useState(() => {
    try {
      const s = getStoredData('raindrop_fabrics_v1', null);
      if (Array.isArray(s)) return s;
    } catch (e) { }
    return procurementFabrics || [];
  });

  useEffect(() => {
    const handleFabricsUpdate = () => {
      try {
        const s = getStoredData('raindrop_fabrics_v1', null);
        if (Array.isArray(s)) setMasterFabricsList(s);
      } catch (e) { }
    };
    window.addEventListener('storage', handleFabricsUpdate);
    window.addEventListener('raindrop_fabrics_updated', handleFabricsUpdate);
    return () => {
      window.removeEventListener('storage', handleFabricsUpdate);
      window.removeEventListener('raindrop_fabrics_updated', handleFabricsUpdate);
    };
  }, []);

  const [articleDetailsMap, setArticleDetailsMap] = useState(() => {
    const map = {};
    if (editingOrder && Array.isArray(editingOrder.articles)) {
      editingOrder.articles.forEach((a, idx) => {
        const key = (a.name || '').trim().toLowerCase();
        if (!key) return;
        map[key] = {
          avgLengthIn: a.avgLength || a.avgGarmentLength || '',
          roles: Array.isArray(a.fabrics) && a.fabrics.length > 0
            ? a.fabrics.map((f, fi) => ({
              id: f.id || `role-${idx}-${fi}-${Date.now()}`,
              role: f.role || f.pieceLabel || '',
              quality: f.fabricQuality || f.fabricName || f.quality || '',
              orderColors: Array.isArray(f.orderColors) ? f.orderColors : [],
              colourConfigs: (f.colourConfigs && typeof f.colourConfigs === 'object') ? f.colourConfigs : {},
              colour: f.color || f.colorName || 'Self',
              process: f.process || '',
              isCustomQualityInput: false
            }))
            : [{
              id: `role-${idx}-0-${Date.now()}`,
              role: '',
              quality: a.fabricQuality || '',
              orderColors: [],
              colour: 'Self',
              process: '',
              isCustomQualityInput: false
            }]
        };
      });
    }
    return map;
  });
  const [fabricModalTarget, setFabricModalTarget] = useState(null);
  const [openFabricColourDropdown, setOpenFabricColourDropdown] = useState(null);
  const [fabricColourSearch, setFabricColourSearch] = useState('');
  const [openOrderColourDropdown, setOpenOrderColourDropdown] = useState(null);
  const [openBuyerDropdown, setOpenBuyerDropdown] = useState(null);
  const [buyerSearch, setBuyerSearch] = useState('');
  const [mainArticles, setMainArticles] = useState(() => {
    if (Array.isArray(editingOrder?.mainArticles)) return editingOrder.mainArticles;
    if (editingOrder?.mainArticle) return [editingOrder.mainArticle];
    return [];
  });
  const [isDirty, setIsDirty] = useState(false);
  const [showBackConfirmModal, setShowBackConfirmModal] = useState(false);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2500);
  };

  // Close open colour dropdown on outside click
  useEffect(() => {
    const close = () => {
      setOpenColourSlotDropdown(null);
      setOpenFabricColourDropdown(null);
      setOpenOrderColourDropdown(null);
      setOpenBuyerDropdown(null);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  // Mark form dirty when user edits order data, and warn on browser unload
  const initialMountRef = React.useRef(true);
  useEffect(() => {
    if (initialMountRef.current) {
      initialMountRef.current = false;
      return;
    }
    setIsDirty(true);
  }, [orderInfo, buyers, configs, articleDetailsMap, mainArticles]);

  useEffect(() => {
    if (isDirty) {
      markDirty('order-wizard');
    } else {
      clearDirty('order-wizard');
    }
    if (!isDirty) return;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isDirty]);

  useEffect(() => () => clearDirty('order-wizard'), []);

  const saveHandlerRef = React.useRef(null);
  useEffect(() => {
    return registerSaveHandler(() => saveHandlerRef.current?.());
  }, []);

  const handleAttemptBack = () => {
    if (isDirty) {
      setShowBackConfirmModal(true);
    } else if (onCancel) {
      onCancel();
    }
  };

  const allArticlePool = useMemo(() => {
    const fromMaster = masterArticles.map(a => a.name).filter(Boolean);
    const merged = [...fromMaster];
    customArticles.forEach(a => {
      if (!merged.some(m => m.toLowerCase() === a.toLowerCase())) merged.push(a);
    });
    return merged;
  }, [masterArticles, customArticles]);

  const allColourPool = useMemo(() => {
    const fromMaster = masterColors.filter(c => c.active !== false).map(c => c.name).filter(Boolean);
    const merged = [...fromMaster];
    customColours.forEach(c => {
      if (!merged.some(m => m.toLowerCase() === c.toLowerCase())) merged.push(c);
    });
    return merged;
  }, [masterColors, customColours]);

  const getCfg = (buyerId, colour) => {
    const existing = configs[buyerId]?.[colour];
    if (existing) return existing;
    return {
      ...createDefaultColourConfig(),
      sizeCategory: defaultSizeCategory,
      sizes: []
    };
  };

  const updateCfg = (buyerId, colour, updater) => {
    setConfigs(prev => {
      const buyerMap = prev[buyerId] || {};
      const cur = buyerMap[colour] || {
        ...createDefaultColourConfig(),
        sizeCategory: defaultSizeCategory,
        sizes: []
      };
      const next = typeof updater === 'function' ? updater(cur) : { ...cur, ...updater };
      return {
        ...prev,
        [buyerId]: {
          ...buyerMap,
          [colour]: next
        }
      };
    });
  };

  const sortSizesByCategory = (list, sizeCategory) => {
    const arr = Array.isArray(list) ? list : [];
    const orderRef = sizeCategoriesMap[sizeCategory] || sizeCategoriesMap[defaultSizeCategory] || Array.from(new Set(Object.values(sizeCategoriesMap).flat()));
    const rank = new Map();
    orderRef.forEach((sz, idx) => rank.set(sz, idx));
    return [...arr].sort((a, b) => {
      const rA = rank.has(a) ? rank.get(a) : 9999;
      const rB = rank.has(b) ? rank.get(b) : 9999;
      return rA - rB;
    });
  };

  const getArticleSizes = (cfg, article) => {
    if (cfg.differentSizesPerArticle) {
      const list = cfg.perArticleSizes?.[article];
      if (Array.isArray(list)) return sortSizesByCategory(list, cfg.sizeCategory);
    }
    return Array.isArray(cfg.sizes) ? sortSizesByCategory(cfg.sizes, cfg.sizeCategory) : [];
  };

  const getUnionConfigSizes = (cfg) => {
    const articles = cfg.articles || [];
    if (!cfg.differentSizesPerArticle || articles.length === 0) {
      return Array.isArray(cfg.sizes) ? sortSizesByCategory(cfg.sizes, cfg.sizeCategory) : [];
    }
    const allKnown = Array.from(new Set(Object.values(sizeCategoriesMap).flat()));
    const activeSet = new Set();
    articles.forEach(art => {
      getArticleSizes(cfg, art).forEach(sz => activeSet.add(sz));
    });
    const ordered = allKnown.filter(sz => activeSet.has(sz));
    activeSet.forEach(sz => {
      if (!ordered.includes(sz)) ordered.push(sz);
    });
    return ordered;
  };

  const computeConfigMatrix = (cfg) => {
    const articles = cfg.articles || [];
    const unionSizes = getUnionConfigSizes(cfg);
    const rows = {};
    let grandTotal = 0;

    const ratioParts = String(cfg.ratioStr || '')
      .split(':')
      .map(p => parseFloat(p.trim()))
      .filter(n => !isNaN(n) && n >= 0);
    const sets = parseFloat(cfg.ratioSets) || 0;

    articles.forEach(art => {
      const artSizes = getArticleSizes(cfg, art);
      rows[art] = { cells: {}, total: 0 };

      unionSizes.forEach((sz, idx) => {
        if (!artSizes.includes(sz)) {
          rows[art].cells[sz] = null;
          return;
        }
        let val = 0;
        if (cfg.mode === 'ratio') {
          const artSzIdx = artSizes.indexOf(sz);
          const rVal = ratioParts[artSzIdx] !== undefined ? ratioParts[artSzIdx] : (ratioParts[idx] || 0);
          val = Math.round(rVal * sets);
        } else {
          const raw = cfg.manualMatrix?.[art]?.[sz];
          val = raw === '' || raw === undefined ? 0 : parseInt(raw, 10) || 0;
        }
        rows[art].cells[sz] = val;
        rows[art].total += val;
      });
      grandTotal += rows[art].total;
    });

    return { articles, sizes: unionSizes, rows, grandTotal };
  };

  const checkAllColourBoxesSaved = (nextConfigs = configs, nextBuyers = buyers) => {
    if (!nextBuyers || nextBuyers.length === 0) return false;
    let totalBoxes = 0;
    for (const b of nextBuyers) {
      const cols = (b.colours || []).filter(c => c && c.trim());
      if (cols.length === 0) return false;
      for (const col of cols) {
        totalBoxes++;
        const c = nextConfigs[b.id]?.[col];
        if (!c?.isSaved) return false;
      }
    }
    return totalBoxes > 0;
  };

  // Buyer handlers
  const applyBuyerCount = (count) => {
    const clamped = Math.max(1, Math.min(10, count));
    setBuyerCountInput(String(clamped));
    setBuyers(prev => {
      const next = [...prev];
      while (next.length < clamped) {
        next.push({ id: `b-${Date.now()}-${next.length + 1}`, name: '', colours: [] });
      }
      if (next.length > clamped) {
        next.splice(clamped);
      }
      return next;
    });
    setAllSavedConsolidated(false);
  };

  const handleBuyerCountChange = (val) => {
    setBuyerCountInput(val);
    if (val === '') {
      setBuyers([]);
      setAllSavedConsolidated(false);
      return;
    }
    const parsed = parseInt(val, 10);
    if (!isNaN(parsed) && parsed >= 1) {
      applyBuyerCount(parsed);
    }
  };

  const handleBuyerCountBlur = () => {
    if (buyerCountInput === '') return;
    const parsed = parseInt(buyerCountInput, 10);
    applyBuyerCount(!isNaN(parsed) && parsed >= 1 ? parsed : buyers.length || 1);
  };

  const handleRemoveBuyer = (buyerId) => {
    if (buyers.length <= 1) {
      showToast('At least 1 buyer is required');
      return;
    }
    setBuyers(prev => prev.filter(b => b.id !== buyerId));
    setConfigs(prev => {
      const copy = { ...prev };
      delete copy[buyerId];
      return copy;
    });
  };

  const handleBuyerNameChange = (buyerId, newName) => {
    setBuyers(prev => prev.map(b => (b.id === buyerId ? { ...b, name: newName } : b)));
  };

  const applyBuyerColourCount = (buyerId, count) => {
    const clamped = Math.max(1, Math.min(10, count));
    setColourCountInputs(prev => ({ ...prev, [buyerId]: String(clamped) }));
    setBuyers(prev => prev.map(b => {
      if (b.id !== buyerId) return b;
      const nextCols = [...(b.colours || [])];
      while (nextCols.length < clamped) nextCols.push('');
      if (nextCols.length > clamped) nextCols.splice(clamped);
      return { ...b, colours: nextCols };
    }));
    setAllSavedConsolidated(false);
  };

  const handleBuyerColourCountChange = (buyerId, val) => {
    setColourCountInputs(prev => ({ ...prev, [buyerId]: val }));
    const parsed = parseInt(val, 10);
    if (!isNaN(parsed) && parsed >= 1) {
      applyBuyerColourCount(buyerId, parsed);
    }
  };

  const handleBuyerColourCountBlur = (buyerId, currentCount) => {
    const raw = colourCountInputs[buyerId];
    if ((raw === undefined || raw === '') && currentCount === 0) return;
    const parsed = parseInt(raw, 10);
    applyBuyerColourCount(buyerId, !isNaN(parsed) && parsed >= 1 ? parsed : (currentCount || 1));
  };

  const handleSelectBuyerColourSlot = (buyerId, slotIdx, colourName) => {
    const clean = String(colourName || '').trim();
    if (!clean) return;
    const buyer = buyers.find(b => b.id === buyerId);
    const oldCol = buyer?.colours?.[slotIdx];

    setBuyers(prev => prev.map(b => {
      if (b.id !== buyerId) return b;
      const nextCols = [...b.colours];
      nextCols[slotIdx] = clean;
      return { ...b, colours: nextCols };
    }));

    setConfigs(prev => {
      const buyerMap = { ...(prev[buyerId] || {}) };
      if (oldCol && oldCol !== clean && buyerMap[oldCol] && !buyerMap[clean]) {
        buyerMap[clean] = { ...buyerMap[oldCol] };
      }
      if (!buyerMap[clean]) {
        buyerMap[clean] = createDefaultColourConfig();
      }
      return { ...prev, [buyerId]: buyerMap };
    });

    setOpenColourSlotDropdown(null);
    setAllSavedConsolidated(false);
  };

  const handleAddCustomColour = (buyerId, slotIdx) => {
    const key = `${buyerId}:${slotIdx}`;
    const rawVal = (customColourInputs[key] || '').trim();
    if (!rawVal) return;
    const val = autoCapitalizeWords(rawVal);
    if (!allColourPool.some(c => c.toLowerCase() === val.toLowerCase())) {
      setCustomColours(prev => [...prev, val]);
      const newColObj = {
        id: `COL-${Date.now()}`,
        name: val,
        hex: getColourDot(val, masterColors),
        hexCode: getColourDot(val, masterColors),
        category: 'Primary',
        quarterTag: 'All Season',
        active: true
      };
      const nextMaster = deduplicateColors([...masterColors, newColObj]);
      setMasterColors(nextMaster);
      setStoredColorsMaster(nextMaster);
    }
    setCustomColourInputs(prev => ({ ...prev, [key]: '' }));
    handleSelectBuyerColourSlot(buyerId, slotIdx, val);
  };

  // Config handlers
  const handleToggleArticle = (buyerId, colour, article) => {
    updateCfg(buyerId, colour, cur => {
      const exists = cur.articles.includes(article);
      const nextArts = exists ? cur.articles.filter(a => a !== article) : [...cur.articles, article];
      const nextPerArt = { ...(cur.perArticleSizes || {}) };
      const fallback = cur.sizes?.length ? [...cur.sizes] : ['S', 'M', 'L', 'XL'];
      nextArts.forEach(a => {
        if (!Array.isArray(nextPerArt[a]) || nextPerArt[a].length === 0) {
          nextPerArt[a] = [...fallback];
        }
      });
      return { ...cur, articles: nextArts, perArticleSizes: nextPerArt };
    });
  };

  const handleAddCustomArticle = (buyerId, colour) => {
    const key = `${buyerId}:${colour}`;
    const raw = (customArticleInputs[key] || '').trim();
    if (!raw) return;
    const val = autoCapitalizeWords(raw);
    const existing = allArticlePool.find(a => a.toLowerCase() === val.toLowerCase());
    const canonical = existing || val;
    if (!existing) {
      setCustomArticles(prev => [...prev, canonical]);
      const storedArts = getStoredArticlesMaster();
      const newArtObj = {
        id: `ART-${Date.now()}`,
        name: canonical,
        emoji: '👕',
        icon: '👕',
        active: true,
        sortOrder: (Array.isArray(storedArts) ? storedArts.length : 0) + 1
      };
      const nextArts = [...(Array.isArray(storedArts) ? storedArts : []), newArtObj];
      setStoredArticlesMaster(nextArts);
      setMasterArticles(loadSyncedArticles());
    }
    setCustomArticleInputs(prev => ({ ...prev, [key]: '' }));
    updateCfg(buyerId, colour, cur => {
      const nextArts = cur.articles.includes(canonical) ? cur.articles : [...cur.articles, canonical];
      return { ...cur, articles: nextArts };
    });
  };

  const handleRatioChange = (buyerId, colour, rawVal) => {
    const cfg = getCfg(buyerId, colour);
    const unionSizes = getUnionConfigSizes(cfg);
    const maxParts = Math.max(1, unionSizes.length);
    const digitsOnly = String(rawVal || '').replace(/[^0-9]/g, '').slice(0, maxParts);
    const formatted = digitsOnly.split('').join(':');
    updateCfg(buyerId, colour, { ratioStr: formatted });
  };

  const handleSetEntryMode = (buyerId, colour, mode) => {
    updateCfg(buyerId, colour, cur => {
      if (cur.mode === mode) return cur;
      const nextManual = { ...(cur.manualMatrix || {}) };
      if (mode === 'manual' && cur.mode === 'ratio') {
        const matrix = computeConfigMatrix(cur);
        matrix.articles.forEach(art => {
          nextManual[art] = { ...(nextManual[art] || {}) };
          matrix.sizes.forEach(sz => {
            const v = matrix.rows[art]?.cells[sz];
            if (v !== null && v !== undefined) nextManual[art][sz] = v;
          });
        });
      }
      return { ...cur, mode, manualMatrix: nextManual };
    });
  };

  const handleSaveColourCard = (buyerId, colour) => {
    const cfg = getCfg(buyerId, colour);
    if (!cfg.articles || cfg.articles.length === 0) {
      showToast('Select at least 1 article before saving');
      return;
    }
    if (getUnionConfigSizes(cfg).length === 0) {
      showToast('Select at least 1 size before saving');
      return;
    }
    const hasMainSelected = (cfg.articles || []).some((art) =>
      mainArticles.some((m) => m.toLowerCase() === String(art || '').toLowerCase())
    );
    if (!hasMainSelected) {
      showToast('Select at least 1 Main Article checkbox before saving');
      return;
    }
    const nextConfigs = {
      ...configs,
      [buyerId]: {
        ...(configs[buyerId] || {}),
        [colour]: { ...cfg, isSaved: true }
      }
    };
    setConfigs(nextConfigs);
    if (checkAllColourBoxesSaved(nextConfigs, buyers)) {
      setAllSavedConsolidated(true);
      showToast('All boxes saved & consolidated!');
    } else {
      showToast(`${colour} saved`);
    }
  };

  const handleCopyFromPreviousColour = (buyerId, targetCol, sourceCol) => {
    const src = getCfg(buyerId, sourceCol);
    const cloned = JSON.parse(JSON.stringify(src));
    cloned.isSaved = false;
    updateCfg(buyerId, targetCol, () => cloned);
    showToast(`Copied settings from ${sourceCol}`);
  };

  // Consolidated summary computation
  const consolidatedSummary = useMemo(() => {
    const colourGroups = {};
    const colourOrder = [];

    buyers.forEach((buyer, bIdx) => {
      const bName = buyer.name.trim() || `Buyer ${bIdx + 1}`;
      (buyer.colours || []).forEach(col => {
        const cleanCol = (col || '').trim();
        if (!cleanCol) return;
        const cfg = getCfg(buyer.id, cleanCol);
        if (!cfg.isSaved || !cfg.articles || cfg.articles.length === 0) return;
        const matrix = computeConfigMatrix(cfg);

        if (!colourGroups[cleanCol]) {
          colourGroups[cleanCol] = {
            colour: cleanCol,
            articlesOrder: [],
            sizesSet: new Set(),
            combinedRows: {},
            buyerBreakdowns: []
          };
          colourOrder.push(cleanCol);
        }

        const grp = colourGroups[cleanCol];
        matrix.sizes.forEach(sz => grp.sizesSet.add(sz));
        matrix.articles.forEach(art => {
          if (!grp.articlesOrder.includes(art)) grp.articlesOrder.push(art);
          if (!grp.combinedRows[art]) grp.combinedRows[art] = { cells: {}, total: 0 };
          matrix.sizes.forEach(sz => {
            const v = matrix.rows[art]?.cells[sz];
            if (v !== null && v !== undefined) {
              grp.combinedRows[art].cells[sz] = (grp.combinedRows[art].cells[sz] || 0) + v;
              grp.combinedRows[art].total += v;
            }
          });
        });

        grp.buyerBreakdowns.push({ buyerId: buyer.id, buyerName: bName, cfg, matrix });
      });
    });

    return { colourGroups, colourOrder };
  }, [buyers, configs]);

  // Totals across all buyers & articles
  const { grandTotalOrderPieces, activeArticleTotals } = useMemo(() => {
    let total = 0;
    const artTotals = {};
    buyers.forEach(buyer => {
      (buyer.colours || []).forEach(col => {
        const cleanCol = (col || '').trim();
        if (!cleanCol) return;
        const cfg = getCfg(buyer.id, cleanCol);
        const matrix = computeConfigMatrix(cfg);
        matrix.articles.forEach(art => {
          const t = matrix.rows[art]?.total || 0;
          artTotals[art] = (artTotals[art] || 0) + t;
          total += t;
        });
      });
    });
    return { grandTotalOrderPieces: total, activeArticleTotals: artTotals };
  }, [buyers, configs]);

  // Save Order Payload (compatible with OrderDetailView & ERP)
  const handleFinalSave = (status) => {
    const finalStyleName = autoCapitalizeWords(orderInfo.styleName.trim());
    if (status !== 'Draft' && !finalStyleName) {
      alert('Please enter Style / Design Name before proceeding.');
      return false;
    }

    const activeArticleNames = Object.keys(activeArticleTotals);
    if (activeArticleNames.length > 0) {
      const hasMainSelected = mainArticles.some((a) =>
        activeArticleNames.some((act) => act.toLowerCase() === String(a || '').toLowerCase())
      );
      if (!hasMainSelected) {
        alert('Please select at least one Main Article checkbox before saving or proceeding.');
        return false;
      }
    }
    const articlesList = activeArticleNames.map((artName, idx) => {
      const mArt = masterArticles.find(a => a.name.toLowerCase() === artName.toLowerCase());
      const detail = articleDetailsMap[artName.trim().toLowerCase()];
      const mappedFabrics = detail?.roles
        ? detail.roles.map(r => ({
          id: r.id,
          role: r.role || '',
          pieceLabel: r.role || '',
          fabricQuality: r.quality || '',
          fabricName: r.quality || '',
          orderColors: Array.isArray(r.orderColors) ? r.orderColors : [],
          colourConfigs: (r.colourConfigs && typeof r.colourConfigs === 'object') ? r.colourConfigs : {},
          color: r.colour || 'Self',
          colorName: r.colour || 'Self',
          process: r.process || ''
        }))
        : [];
      return {
        id: mArt?.id || `ART-${idx + 1}`,
        name: autoCapitalizeWords(artName),
        emoji: mArt?.emoji || '👕',
        totalPieces: activeArticleTotals[artName] || 0,
        avgLength: detail?.avgLengthIn || '',
        avgGarmentLength: detail?.avgLengthIn || '',
        fabricQuality: mappedFabrics[0]?.fabricQuality || '',
        fabrics: mappedFabrics
      };
    });

    const mappedCustomerOrders = buyers.map((b, bIdx) => {
      const custObj = masterCustomers.find(c => c.name.toLowerCase() === b.name.trim().toLowerCase());
      const validCols = (b.colours || []).filter(c => c && c.trim());
      const sizeConfigs = {};
      let custTotal = 0;

      validCols.forEach(col => {
        const cfg = getCfg(b.id, col);
        const matrix = computeConfigMatrix(cfg);
        custTotal += matrix.grandTotal;
        matrix.articles.forEach(artName => {
          const artObj = articlesList.find(a => a.name.toLowerCase() === artName.toLowerCase());
          const artId = artObj?.id || artName;
          const artSizes = getArticleSizes(cfg, artName);
          const sizeQtys = {};
          artSizes.forEach(sz => {
            const q = matrix.rows[artName]?.cells[sz];
            if (q !== null && q !== undefined && q > 0) sizeQtys[sz] = q;
          });
          sizeConfigs[`${artId}_${col}`] = {
            seriesConfigs: [{ seriesId: cfg.sizeCategory || 'Common', selectedSizes: artSizes, sizeQtys }]
          };
        });
      });

      return {
        customerId: custObj?.id || b.id,
        wizardBuyerId: b.id,
        customerName: b.name.trim() || `Buyer ${bIdx + 1}`,
        selectedColors: validCols,
        sizeConfigs,
        totalPieces: custTotal
      };
    });

    const isDraft = status === 'Draft';
    const isAlreadyConfirmed = (editingOrder?.status === 'Confirmed' || editingOrder?.stage === 'Confirmed') && !isDraft;
    const finalStatus = isDraft ? 'Draft' : (isAlreadyConfirmed ? 'Confirmed' : 'Pending Confirmation');
    const finalStage = isDraft ? 'Draft' : (isAlreadyConfirmed ? 'Confirmed' : 'Pending Confirmation');

    const payload = {
      ...(editingOrder || {}),
      id: orderInfo.orderId,
      styleName: finalStyleName || 'Untitled Order',
      orderDate: orderInfo.orderDate,
      expectedDelivery: orderInfo.expectedDelivery || '',
      priority: orderInfo.priority || 'Normal',
      status: finalStatus,
      stage: finalStage,
      hasProceededToNextStep: !isDraft,
      mainArticles: mainArticles.length > 0 ? mainArticles : (activeArticleNames[0] ? [activeArticleNames[0]] : []),
      mainArticle: mainArticles[0] || activeArticleNames[0] || '',
      totalGarments: grandTotalOrderPieces || 0,
      totalFabricGreige: 0,
      totalFabricDyed: 0,
      articles: articlesList,
      customerOrders: mappedCustomerOrders,
      fabricConsumptions: [],
      fabricQualityGroups: editingOrder?.fabricQualityGroups || [],
      wizardConfigs: configs,
      updatedAt: new Date().toISOString()
    };

    const saved = getStoredData('erp_sales_orders_v1', []);
    const updated = [payload, ...saved.filter(o => o.id !== payload.id)];
    setStoredData('erp_sales_orders_v1', updated);

    if (onSaveOrder) {
      clearAllDirty();
      setIsDirty(false);
      onSaveOrder(payload, status);
    }
    return true;
  };
  saveHandlerRef.current = () => handleFinalSave(editingOrder?.status === 'Confirmed' ? 'Confirmed' : 'Draft');

  const allKnownSizes = useMemo(
    () => Array.from(new Set(Object.values(sizeCategoriesMap).flat())),
    [sizeCategoriesMap]
  );

  const allOrderColors = useMemo(() => {
    const set = new Set();
    buyers.forEach(b => {
      (b.colours || []).forEach(c => {
        const clean = (c || '').trim();
        if (clean) set.add(clean);
      });
    });
    return Array.from(set);
  }, [buyers]);

  const activeArticleNamesList = useMemo(() => Object.keys(activeArticleTotals), [activeArticleTotals]);

  const getArticleDetail = (artName, aIdx) => {
    const key = (artName || '').trim().toLowerCase();
    return articleDetailsMap[key] || {
      avgLengthIn: '',
      roles: [{ id: `role-${aIdx}-0-${key}`, role: '', quality: '', orderColors: [], colour: 'Self', process: '', isCustomQualityInput: false }]
    };
  };

  const updateArticleDetail = (artName, aIdx, updater) => {
    const key = (artName || '').trim().toLowerCase();
    setArticleDetailsMap(prev => {
      const cur = prev[key] || {
        avgLengthIn: '',
        roles: [{ id: `role-${aIdx}-0-${key}`, role: '', quality: '', orderColors: [], colour: 'Self', process: '', isCustomQualityInput: false }]
      };
      const next = typeof updater === 'function' ? updater(cur) : { ...cur, ...updater };
      return { ...prev, [key]: next };
    });
  };

  const renderCustomerDropdown = (buyerId, currentName, placeholder, widthPx, keyId) => {
    const isOpen = openBuyerDropdown === keyId;
    const activeCustomers = masterCustomers.filter(c => c && c.active !== false && c.name);
    const q = buyerSearch.trim().toLowerCase();
    const filtered = activeCustomers.filter(c => !q || c.name.toLowerCase().includes(q));
    const exactMatch = activeCustomers.some(c => c.name.toLowerCase() === q);

    return (
      <div className="position-relative" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="form-select form-select-sm bg-white fw-bold fs-12 text-start text-truncate"
          style={{ width: widthPx, height: '30px', borderColor: '#cbd5e1', color: currentName ? '#0f172a' : '#94a3b8' }}
          onClick={(e) => {
            e.stopPropagation();
            setBuyerSearch('');
            setOpenBuyerDropdown(prev => prev === keyId ? null : keyId);
          }}
        >
          {currentName || placeholder}
        </button>
        {isOpen && (
          <div
            className="position-absolute start-0 mt-1 bg-white border rounded-3 shadow-lg p-1.5"
            style={{ zIndex: 1060, minWidth: '210px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="d-flex align-items-center gap-1 mb-1">
              <input
                type="text"
                className="form-control form-control-sm fs-11"
                placeholder="Search customer..."
                value={buyerSearch}
                onChange={(e) => setBuyerSearch(e.target.value)}
                autoFocus
              />
              <button
                type="button"
                className="btn btn-sm btn-primary px-2 py-1 fw-bold flex-shrink-0"
                title="Add New Customer to Master"
                onClick={() => {
                  setOpenBuyerDropdown(null);
                  setNewCustomerModal({
                    open: true,
                    buyerId
                  });
                }}
              >
                +
              </button>
            </div>
            <div style={{ maxHeight: '190px', overflowY: 'auto' }}>
              {filtered.map(c => {
                const isSelected = (currentName || '').toLowerCase() === c.name.toLowerCase();
                return (
                  <button
                    key={c.id || c.name}
                    type="button"
                    className={`btn btn-sm w-100 d-flex align-items-center justify-content-start fs-12 px-2.5 py-1.5 rounded-2 ${isSelected ? 'bg-primary text-white fw-bold' : 'btn-light border-0 text-dark'
                      }`}
                    style={{ textAlign: 'left' }}
                    onClick={() => {
                      handleBuyerNameChange(buyerId, c.name);
                      setOpenBuyerDropdown(null);
                    }}
                  >
                    {c.name}
                  </button>
                );
              })}
              {filtered.length === 0 && !q && (
                <div className="text-muted fs-11 text-center py-2">No customers in master</div>
              )}
              {q && !exactMatch && (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary w-100 text-start fs-11 fw-bold px-2 py-1 mt-1 rounded-2"
                  onClick={() => {
                    handleBuyerNameChange(buyerId, autoCapitalizeWords(buyerSearch.trim()));
                    setOpenBuyerDropdown(null);
                  }}
                >
                  + Use "{autoCapitalizeWords(buyerSearch.trim())}"
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="p-3 p-md-4" style={{ backgroundColor: '#f8fafc', minHeight: '100vh', color: '#0f172a' }}>
      <div className="mx-auto" style={{ maxWidth: '1320px' }}>
        {/* Header */}
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
          <div className="d-flex align-items-center gap-2.5">
            <button
              type="button"
              className="btn btn-light btn-sm border rounded-circle d-flex align-items-center justify-content-center"
              style={{ width: '36px', height: '36px', borderColor: '#cbd5e1' }}
              data-local-back-confirm="true"
              onClick={handleAttemptBack}
              title="Back to Orders"
            >
              <i className="ti ti-arrow-left fs-16"></i>
            </button>
            <div>
              <h4 className="mb-0 fw-bold text-dark fs-18">
                {editingOrder ? `Edit Sales Order (${orderInfo.orderId})` : 'New Sales Order'}
              </h4>
              <p className="mb-0 text-muted fs-12">
                Multi-buyer &amp; colour consolidation intake (Fabric &amp; consumption configured in next step)
              </p>
            </div>
          </div>

          <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-3 py-1.5 font-monospace fs-12 fw-bold">
            {orderInfo.orderId}
          </span>
        </div>

        {/* 1. Compact Top Order Setup Bar (Design Name, Dates, Buyers & Colours) */}
        <div className="bg-white rounded-4 border shadow-2xs p-3 p-md-4 mb-3" style={{ borderColor: '#e2e8f0' }}>
          <div className="row g-3 align-items-end mb-3">
            <div className="col-12 col-md-4">
              <label className="form-label fs-12 fw-bold text-secondary mb-1">Style / Design Name *</label>
              <input
                type="text"
                className="form-control form-control-sm fw-bold fs-13"
                style={{ height: '36px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                placeholder="e.g. Graphic Flower"
                value={orderInfo.styleName}
                onChange={(e) => setOrderInfo(prev => ({ ...prev, styleName: e.target.value }))}
                onBlur={(e) => setOrderInfo(prev => ({ ...prev, styleName: autoCapitalizeWords(e.target.value.trim()) }))}
              />
            </div>
            <div className="col-6 col-md-2">
              <label className="form-label fs-12 fw-bold text-secondary mb-1">Order Date</label>
              <input
                type="date"
                className="form-control form-control-sm fs-12"
                style={{ height: '36px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                value={orderInfo.orderDate}
                onChange={(e) => setOrderInfo(prev => ({ ...prev, orderDate: e.target.value }))}
              />
            </div>
            <div className="col-6 col-md-2">
              <label className="form-label fs-12 fw-bold text-secondary mb-1">Expected Delivery</label>
              <input
                type="date"
                className="form-control form-control-sm fs-12"
                style={{ height: '36px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                value={orderInfo.expectedDelivery}
                onChange={(e) => setOrderInfo(prev => ({ ...prev, expectedDelivery: e.target.value }))}
              />
            </div>
            <div className="col-6 col-md-2">
              <label className="form-label fs-12 fw-bold text-secondary mb-1">Priority</label>
              <select
                className="form-select form-select-sm fs-12 fw-semibold"
                style={{ height: '36px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                value={orderInfo.priority}
                onChange={(e) => setOrderInfo(prev => ({ ...prev, priority: e.target.value }))}
              >
                <option value="Normal">Normal</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
            <div className="col-6 col-md-2">
              <label className="form-label fs-12 fw-bold text-secondary mb-1">Buyers Count</label>
              <div className="input-group input-group-sm" style={{ height: '36px' }}>
                <button
                  type="button"
                  className="btn btn-light border fw-bold px-2.5"
                  style={{ borderColor: '#cbd5e1', color: '#2e37a4' }}
                  onClick={() => applyBuyerCount(Math.max(1, buyers.length - 1))}
                  title="Decrease buyers"
                >
                  −
                </button>
                <input
                  type="number"
                  min="1"
                  max="10"
                  placeholder="0"
                  className="form-control text-center fw-bold fs-13 bg-white"
                  style={{ borderColor: '#cbd5e1', color: '#2e37a4' }}
                  value={buyerCountInput}
                  onChange={(e) => handleBuyerCountChange(e.target.value)}
                  onBlur={handleBuyerCountBlur}
                />
                <button
                  type="button"
                  className="btn btn-light border fw-bold px-2.5"
                  style={{ borderColor: '#cbd5e1', color: '#2e37a4' }}
                  onClick={() => applyBuyerCount(Math.min(10, buyers.length + 1))}
                  title="Increase buyers"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Buyer Chips & Colour Slots */}
          {buyers.length > 0 && (
            <div className="pt-2.5 border-top d-flex flex-wrap gap-2.5 align-items-center" style={{ borderColor: '#f1f5f9' }}>
              <datalist id="wizard-customer-master-list">
                {masterCustomers.map(c => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>

              {buyers.map((b, bIdx) => {
                const displayLabel = b.name.trim() || `Buyer ${bIdx + 1}`;
                return (
                  <div
                    key={b.id}
                    className="d-flex flex-wrap align-items-center gap-2.5 px-3 py-2 rounded-3 bg-white border shadow-2xs w-100"
                    style={{ borderColor: '#e2e8f0' }}
                  >
                    {/* Buyer Section */}
                    <div className="d-flex align-items-center gap-2 pe-2.5 border-end" style={{ borderColor: '#e2e8f0' }}>
                      <span className="badge text-white fs-11 fw-bold px-2 py-1" style={{ backgroundColor: '#2e37a4' }}>B{bIdx + 1}</span>
                      {renderCustomerDropdown(b.id, b.name, `Buyer ${bIdx + 1}`, '165px', `top_${b.id}`)}
                    </div>

                    {/* Colours Section */}
                    <div className="d-flex flex-wrap align-items-center gap-2 flex-grow-1">
                      <span className="fs-11 fw-bold d-inline-flex align-items-center gap-1" style={{ color: '#2e37a4' }}>
                        <i className="ti ti-palette fs-13"></i>
                        Colours ({displayLabel}):
                      </span>
                      <input
                        type="number"
                        min="1"
                        max="10"
                        placeholder="0"
                        className="form-control form-control-sm text-center fw-bold bg-white fs-12"
                        style={{ width: '54px', height: '30px', borderColor: '#a5b4fc', color: '#2e37a4' }}
                        value={colourCountInputs[b.id] !== undefined ? colourCountInputs[b.id] : (b.colours.length > 0 ? b.colours.length : '')}
                        onChange={(e) => handleBuyerColourCountChange(b.id, e.target.value)}
                        onBlur={() => handleBuyerColourCountBlur(b.id, b.colours.length)}
                      />

                      {b.colours.map((col, sIdx) => {
                        const slotKey = `${b.id}:${sIdx}`;
                        const isOpen = openColourSlotDropdown === slotKey;
                        return (
                          <div key={slotKey} className="position-relative">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setColourSlotSearch('');
                                setOpenColourSlotDropdown(isOpen ? null : slotKey);
                              }}
                              className="btn btn-sm d-inline-flex align-items-center gap-1.5 fs-12 fw-bold"
                              style={col ? {
                                height: '30px',
                                backgroundColor: '#ffffff',
                                borderColor: '#2e37a4',
                                borderWidth: '1.5px',
                                color: '#2e37a4',
                                borderRadius: '8px',
                                boxShadow: '0 1px 2px rgba(46, 55, 164, 0.12)'
                              } : {
                                height: '30px',
                                backgroundColor: '#ffffff',
                                borderColor: '#c7d2fe',
                                borderRadius: '8px'
                              }}
                            >
                              {col && (
                                <span
                                  className="rounded-circle d-inline-block"
                                  style={{
                                    width: '10px',
                                    height: '10px',
                                    backgroundColor: getColourDot(col, masterColors),
                                    border: '1px solid #cbd5e1'
                                  }}
                                />
                              )}
                              <span className={col ? '' : 'text-muted'}>{col || 'Select Colour'}</span>
                              <i className="ti ti-chevron-down fs-11" style={{ color: col ? '#2e37a4' : '#64748b' }}></i>
                            </button>

                            {isOpen && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="position-absolute start-0 mt-1 bg-white border rounded-3 shadow-lg p-2"
                                style={{ width: '240px', zIndex: 1050, borderColor: '#cbd5e1' }}
                              >
                                <div className="d-flex align-items-center gap-1.5 pb-2 mb-1.5 border-bottom">
                                  <div className="position-relative flex-grow-1">
                                    <i
                                      className="ti ti-search text-muted"
                                      style={{
                                        position: 'absolute',
                                        left: '9px',
                                        top: '50%',
                                        transform: 'translateY(-50%)',
                                        fontSize: '12px',
                                        pointerEvents: 'none'
                                      }}
                                    />
                                    <input
                                      type="text"
                                      className="form-control form-control-sm fs-12"
                                      style={{ paddingLeft: '28px' }}
                                      placeholder="Search colour..."
                                      value={colourSlotSearch}
                                      onChange={(e) => setColourSlotSearch(e.target.value)}
                                      autoFocus
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenColourSlotDropdown(null);
                                      setColorModalTarget({ buyerId: b.id, slotIdx: sIdx });
                                    }}
                                    className="btn btn-sm text-white px-2.5 py-1 fs-12 fw-bold flex-shrink-0"
                                    style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                                    title="Add new colour to Color Master"
                                  >
                                    +
                                  </button>
                                </div>
                                <div style={{ maxHeight: '185px', overflowY: 'auto' }} className="d-flex flex-column gap-1">
                                  {(() => {
                                    const q = colourSlotSearch.trim().toLowerCase();
                                    const filteredPool = q
                                      ? allColourPool.filter(opt => opt.toLowerCase().includes(q))
                                      : allColourPool;
                                    if (filteredPool.length === 0) {
                                      return (
                                        <div className="text-muted fs-11 text-center py-2">
                                          No colours found. Click <strong>+</strong> to add in Color Master.
                                        </div>
                                      );
                                    }
                                    return filteredPool.map(opt => (
                                      <button
                                        key={opt}
                                        type="button"
                                        onClick={() => {
                                          handleSelectBuyerColourSlot(b.id, sIdx, opt);
                                          setColourSlotSearch('');
                                        }}
                                        className="btn btn-sm btn-light bg-transparent border-0 text-start justify-content-start d-flex align-items-center gap-2 fs-12 fw-semibold py-1.5 px-2 w-100"
                                      >
                                        <span
                                          className="rounded-circle d-inline-block flex-shrink-0"
                                          style={{
                                            width: '10px',
                                            height: '10px',
                                            backgroundColor: getColourDot(opt, masterColors),
                                            border: '1px solid #cbd5e1'
                                          }}
                                        />
                                        <span className="text-dark">{opt}</span>
                                      </button>
                                    ));
                                  })()}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. Buyers & Side-by-Side Colour Configs */}
        {!allSavedConsolidated && (
          <div className="d-flex flex-column gap-3 mb-3">
            {buyers.map((buyer, bIdx) => {
              const validColours = (buyer.colours || []).filter(c => c && c.trim());
              return (
                <div key={buyer.id} className="bg-white rounded-4 border shadow-2xs p-3 p-md-4" style={{ borderColor: '#e2e8f0' }}>
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-2.5 mb-3 border-bottom" style={{ borderColor: '#f1f5f9' }}>
                    <div className="d-flex align-items-center gap-2">
                      <span className="badge text-white px-2.5 py-1.5 fs-12 fw-bold" style={{ backgroundColor: '#2e37a4' }}>B{bIdx + 1}</span>
                      <span className="fs-12 fw-bold text-secondary">Buyer Name:</span>
                      <span
                        className="fw-bold fs-13 text-dark px-2.5 py-1 rounded-3 bg-light border"
                        style={{ borderColor: '#e2e8f0' }}
                      >
                        {buyer.name.trim() || `Buyer ${bIdx + 1}`}
                      </span>
                    </div>
                    {buyers.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveBuyer(buyer.id)}
                        className="btn btn-link btn-sm text-danger text-decoration-none fs-12 fw-semibold p-0"
                      >
                        <i className="ti ti-trash me-1"></i>Remove Buyer
                      </button>
                    )}
                  </div>

                  {validColours.length === 0 ? (
                    <div className="text-center text-muted fs-12 py-4 fst-italic">
                      Select a colour for this buyer in the top bar to configure articles and sizes.
                    </div>
                  ) : (
                    <div className="row g-3">
                      {validColours.map((col, cIdx) => {
                        const cfg = getCfg(buyer.id, col);
                        const matrix = computeConfigMatrix(cfg);
                        const prevColours = validColours.slice(0, cIdx);
                        const dotColor = getColourDot(col, masterColors);
                        const artKey = `${buyer.id}:${col}`;

                        if (cfg.isSaved) {
                          return (
                            <div key={col} className="col-12 col-lg-6">
                              <div className="rounded-3 border bg-light p-3 h-100" style={{ borderColor: '#e2e8f0' }}>
                                <div className="d-flex align-items-center justify-content-between gap-2 mb-2.5">
                                  <div className="d-flex align-items-center gap-2">
                                    <span className="rounded-circle d-inline-block" style={{ width: '10px', height: '10px', backgroundColor: dotColor }} />
                                    <span className="fw-bold text-dark fs-14">{col}</span>
                                    <span className="text-muted fs-11">&bull; {cfg.articles.join(' + ')}</span>
                                  </div>
                                  <div className="d-flex align-items-center gap-2">
                                    <span className="badge bg-success-subtle text-success fs-11 px-2 py-1">
                                      <i className="ti ti-check me-1"></i>Saved
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        updateCfg(buyer.id, col, { isSaved: false });
                                        setAllSavedConsolidated(false);
                                      }}
                                      className="btn btn-sm btn-white border fs-12 fw-bold px-2.5 py-1"
                                    >
                                      <i className="ti ti-pencil me-1"></i>Edit
                                    </button>
                                  </div>
                                </div>
                                <div className="table-responsive bg-white rounded-3 border">
                                  <table className="table table-sm mb-0 fs-12">
                                    <thead className="table-light">
                                      <tr>
                                        <th style={{ width: '34px' }} className="text-center" title="Select Main Article">Main</th>
                                        <th>Article</th>
                                        {matrix.sizes.map(sz => <th key={sz} className="text-center">{sz}</th>)}
                                        <th className="text-end">Total</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {matrix.articles.map(art => {
                                        const isMain = mainArticles.includes(art);
                                        return (
                                          <tr key={art} style={isMain ? { backgroundColor: '#eef2ff' } : undefined}>
                                            <td className="text-center align-middle">
                                              <input
                                                type="checkbox"
                                                className="form-check-input m-0"
                                                checked={isMain}
                                                disabled={cfg.isSaved}
                                                style={isMain ? { backgroundColor: '#2e37a4', borderColor: '#2e37a4', opacity: cfg.isSaved ? 0.75 : 1 } : { borderColor: '#94a3b8' }}
                                                title={cfg.isSaved ? 'Click Edit to change Main Article' : 'Select as Main Article'}
                                                onChange={() => setMainArticles(prev => prev.includes(art) ? [] : [art])}
                                              />
                                            </td>
                                            <td className="fw-bold">
                                              {art}
                                              {isMain && (
                                                <span className="badge ms-1.5 fs-10 fw-bold text-white" style={{ backgroundColor: '#2e37a4' }}>Main</span>
                                              )}
                                            </td>
                                            {matrix.sizes.map(sz => (
                                              <td key={sz} className="text-center">
                                                {matrix.rows[art]?.cells[sz] === null ? '—' : matrix.rows[art]?.cells[sz]}
                                              </td>
                                            ))}
                                            <td className="text-end fw-bold">{matrix.rows[art]?.total || 0}</td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <div key={col} className="col-12 col-lg-6">
                            <div className="rounded-3 border bg-white p-3 h-100 d-flex flex-column gap-3" style={{ borderColor: '#cbd5e1' }}>
                              {/* Card Header */}
                              <div className="d-flex flex-wrap align-items-center gap-2 pb-2 border-bottom">
                                <div className="d-flex align-items-center gap-2">
                                  <span className="rounded-circle d-inline-block" style={{ width: '10px', height: '10px', backgroundColor: dotColor }} />
                                  <span className="fw-bold text-dark fs-14">{col}</span>
                                  <span className="text-muted fs-12">({buyer.name.trim() || `Buyer ${bIdx + 1}`})</span>
                                </div>
                                {prevColours.length > 0 && (
                                  <div className="d-flex flex-wrap align-items-center gap-1.5">
                                    {prevColours.map(pCol => (
                                      <button
                                        key={pCol}
                                        type="button"
                                        onClick={() => handleCopyFromPreviousColour(buyer.id, col, pCol)}
                                        className="btn btn-sm btn-outline-primary fs-11 fw-bold px-2 py-1"
                                      >
                                        <i className="ti ti-copy me-1"></i>Same as {pCol}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {/* 1. Select Articles */}
                              <div>
                                <div className="d-flex align-items-center justify-content-between mb-1.5">
                                  <span className="fs-11 fw-bold text-uppercase text-secondary">1. Select Articles</span>
                                  <div className="d-flex align-items-center gap-2">
                                    <span className="fs-11 text-muted">{cfg.articles.length} selected</span>
                                    <button
                                      type="button"
                                      onClick={() => setArticleModalTarget({ buyerId: buyer.id, colour: col })}
                                      className="btn btn-sm btn-light border fw-bold fs-11 px-2.5 py-0.5 text-nowrap flex-shrink-0"
                                    >
                                      + Add
                                    </button>
                                  </div>
                                </div>
                                <div className="d-flex flex-wrap gap-1.5">
                                  {allArticlePool.map(art => {
                                    const active = cfg.articles.includes(art);
                                    return (
                                      <button
                                        key={art}
                                        type="button"
                                        onClick={() => handleToggleArticle(buyer.id, col, art)}
                                        className={`btn btn-sm fs-12 fw-bold d-inline-flex align-items-center gap-1 ${active ? 'text-white' : 'btn-light border text-dark'
                                          }`}
                                        style={active ? { backgroundColor: '#2e37a4', borderColor: '#2e37a4' } : {}}
                                      >
                                        <i className={`ti ${active ? 'ti-square-check text-info' : 'ti-square text-muted'} fs-13`}></i>
                                        <span>{art}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* 2. Select Sizes */}
                              <div className="pt-2 border-top">
                                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                                  <span className="fs-11 fw-bold text-uppercase text-secondary">2. Select Sizes</span>
                                </div>

                                {Object.keys(sizeCategoriesMap).length === 0 ? (
                                  <div className="text-center text-muted fs-12 py-3 border rounded-3 border-dashed">
                                    No size series configured in Size Master. Please add a size series in Size Master.
                                  </div>
                                ) : (
                                  <>
                                    <div className="btn-group btn-group-sm mb-2 flex-wrap">
                                      {Object.keys(sizeCategoriesMap).map(cat => {
                                        const isActiveCat = (sizeCategoriesMap[cfg.sizeCategory] ? cfg.sizeCategory : defaultSizeCategory) === cat;
                                        return (
                                          <button
                                            key={cat}
                                            type="button"
                                            onClick={() => {
                                              updateCfg(buyer.id, col, cur => {
                                                const nextPer = { ...(cur.perArticleSizes || {}) };
                                                if (cur.differentSizesPerArticle) {
                                                  (cur.articles || []).forEach(a => { nextPer[a] = []; });
                                                }
                                                return { ...cur, sizeCategory: cat, sizes: [], perArticleSizes: nextPer, ratioStr: '' };
                                              });
                                            }}
                                            className={`btn fs-11 fw-bold ${isActiveCat ? 'text-white' : 'btn-light border text-dark'}`}
                                            style={isActiveCat ? { backgroundColor: '#2e37a4', borderColor: '#2e37a4' } : {}}
                                          >
                                            {cat}
                                          </button>
                                        );
                                      })}
                                    </div>

                                    {!cfg.differentSizesPerArticle ? (
                                      <div className="d-flex flex-wrap gap-1.5">
                                        {(sizeCategoriesMap[cfg.sizeCategory] || sizeCategoriesMap[defaultSizeCategory] || defaultSizes).map(sz => {
                                          const active = (cfg.sizes || []).includes(sz);
                                          return (
                                            <button
                                              key={sz}
                                              type="button"
                                              onClick={() => {
                                                updateCfg(buyer.id, col, cur => {
                                                  const oldSizes = sortSizesByCategory(cur.sizes || [], cur.sizeCategory);
                                                  const list = [...(cur.sizes || [])];
                                                  const idx = list.indexOf(sz);
                                                  let nextRatioStr = cur.ratioStr || '';
                                                  if (idx >= 0) {
                                                    list.splice(idx, 1);
                                                    const orderedIdx = oldSizes.indexOf(sz);
                                                    if (nextRatioStr && orderedIdx >= 0) {
                                                      const parts = String(nextRatioStr).split(':');
                                                      if (orderedIdx < parts.length) {
                                                        parts.splice(orderedIdx, 1);
                                                        nextRatioStr = parts.filter(p => p !== '').join(':');
                                                      }
                                                    }
                                                  } else {
                                                    list.push(sz);
                                                  }
                                                  return { ...cur, sizes: sortSizesByCategory(list, cur.sizeCategory), ratioStr: nextRatioStr };
                                                });
                                              }}
                                              className={`btn btn-sm fs-12 fw-bold ${active ? 'text-white' : 'btn-light border text-secondary'}`}
                                              style={active ? { backgroundColor: '#2e37a4', borderColor: '#2e37a4' } : {}}
                                            >
                                              {sz}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    ) : (
                                      <div className="d-flex flex-column gap-1.5">
                                        {(cfg.articles || []).map(art => (
                                          <div key={art} className="d-flex flex-wrap align-items-center gap-1.5">
                                            <span className="fs-12 fw-bold text-dark" style={{ minWidth: '72px' }}>{art}:</span>
                                            {(sizeCategoriesMap[cfg.sizeCategory] || sizeCategoriesMap[defaultSizeCategory] || defaultSizes).map(sz => {
                                              const artSizes = getArticleSizes(cfg, art);
                                              const active = artSizes.includes(sz);
                                              return (
                                                <button
                                                  key={sz}
                                                  type="button"
                                                  onClick={() => {
                                                    updateCfg(buyer.id, col, cur => {
                                                      const nextPer = { ...(cur.perArticleSizes || {}) };
                                                      const list = [...(nextPer[art] || cur.sizes || [])];
                                                      const idx = list.indexOf(sz);
                                                      if (idx >= 0) {
                                                        list.splice(idx, 1);
                                                      } else {
                                                        list.push(sz);
                                                      }
                                                      nextPer[art] = sortSizesByCategory(list, cur.sizeCategory);
                                                      return { ...cur, perArticleSizes: nextPer };
                                                    });
                                                  }}
                                                  className={`btn btn-xs px-2 py-0.5 fs-11 fw-bold ${active ? 'text-white' : 'btn-light border text-secondary'}`}
                                                  style={active ? { backgroundColor: '#2e37a4', borderColor: '#2e37a4' } : {}}
                                                >
                                                  {sz}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>

                              {/* 3. Quantity Matrix */}
                              <div className="pt-2 border-top">
                                <div className="d-flex align-items-center justify-content-between mb-2">
                                  <span className="fs-11 fw-bold text-uppercase text-secondary">3. Quantity Matrix</span>
                                  <div className="btn-group btn-group-sm">
                                    <button
                                      type="button"
                                      onClick={() => handleSetEntryMode(buyer.id, col, 'ratio')}
                                      className={`btn fs-11 fw-bold ${cfg.mode === 'ratio' ? 'text-white' : 'btn-light border'}`}
                                      style={cfg.mode === 'ratio' ? { backgroundColor: '#2e37a4', borderColor: '#2e37a4' } : {}}
                                    >
                                      Ratio
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSetEntryMode(buyer.id, col, 'manual')}
                                      className={`btn fs-11 fw-bold ${cfg.mode === 'manual' ? 'text-white' : 'btn-light border'}`}
                                      style={cfg.mode === 'manual' ? { backgroundColor: '#2e37a4', borderColor: '#2e37a4' } : {}}
                                    >
                                      Manual
                                    </button>
                                  </div>
                                </div>

                                {cfg.mode === 'ratio' && (
                                  <div className="row g-2 p-2 rounded-3 bg-light border mb-2.5">
                                    <div className="col-6">
                                      <label className="form-label fs-10 fw-bold text-uppercase text-secondary mb-1">
                                        Ratio ({matrix.sizes.join(':')})
                                      </label>
                                      <input
                                        type="text"
                                        className="form-control form-control-sm fw-bold fs-12 bg-white"
                                        placeholder={`e.g. ${matrix.sizes.map(() => '1').join(':')}`}
                                        value={cfg.ratioStr}
                                        onChange={(e) => handleRatioChange(buyer.id, col, e.target.value)}
                                      />
                                    </div>
                                    <div className="col-6">
                                      <label className="form-label fs-10 fw-bold text-uppercase text-secondary mb-1">
                                        Qty - Sets
                                      </label>
                                      <input
                                        type="number"
                                        min="0"
                                        className="form-control form-control-sm fw-bold fs-12 bg-white"
                                        placeholder="e.g. 100"
                                        value={cfg.ratioSets}
                                        onChange={(e) => updateCfg(buyer.id, col, { ratioSets: e.target.value })}
                                      />
                                    </div>
                                  </div>
                                )}

                                {matrix.articles.length === 0 ? (
                                  <div className="text-center text-muted fs-12 py-3 border rounded-3 border-dashed">
                                    Select articles above to enter quantities
                                  </div>
                                ) : matrix.sizes.length === 0 ? (
                                  <div className="text-center text-muted fs-12 py-3 border rounded-3 border-dashed">
                                    Select sizes above to enter quantities
                                  </div>
                                ) : (
                                  <div className="border rounded-3 overflow-hidden">
                                    <div className="table-responsive">
                                      <table className="table table-sm mb-0 fs-12">
                                        <thead className="table-light">
                                          <tr>
                                            <th style={{ width: '34px' }} className="text-center" title="Select Main Article (Required)">Main</th>
                                            <th>Article</th>
                                            {matrix.sizes.map(sz => <th key={sz} className="text-center">{sz}</th>)}
                                            <th className="text-end">Total</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {matrix.articles.map(art => {
                                            const isMain = mainArticles.includes(art);
                                            return (
                                              <tr key={art} style={isMain ? { backgroundColor: '#eef2ff' } : undefined}>
                                                <td className="text-center align-middle">
                                                  <input
                                                    type="checkbox"
                                                    className="form-check-input m-0"
                                                    checked={isMain}
                                                    style={isMain ? { backgroundColor: '#2e37a4', borderColor: '#2e37a4' } : { borderColor: '#94a3b8' }}
                                                    title="Select as Main Article (1 required)"
                                                    onChange={() => setMainArticles(prev => prev.includes(art) ? [] : [art])}
                                                  />
                                                </td>
                                                <td className="fw-bold align-middle">
                                                  {art}
                                                  {isMain && (
                                                    <span className="badge ms-1.5 fs-10 fw-bold text-white" style={{ backgroundColor: '#2e37a4' }}>Main</span>
                                                  )}
                                                </td>
                                                {matrix.sizes.map(sz => {
                                                  const val = matrix.rows[art]?.cells[sz];
                                                  if (val === null) {
                                                    return <td key={sz} className="text-center text-muted align-middle">—</td>;
                                                  }
                                                  if (cfg.mode === 'ratio') {
                                                    return <td key={sz} className="text-center fw-semibold align-middle">{val}</td>;
                                                  }
                                                  const rawVal = cfg.manualMatrix?.[art]?.[sz];
                                                  return (
                                                    <td key={sz} className="text-center align-middle">
                                                      <input
                                                        type="number"
                                                        min="0"
                                                        className="form-control form-control-sm text-center fw-bold px-1 mx-auto"
                                                        style={{ width: '56px', height: '28px', fontSize: '12px' }}
                                                        value={rawVal === undefined ? '' : rawVal}
                                                        onChange={(e) => {
                                                          const v = e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0);
                                                          updateCfg(buyer.id, col, cur => ({
                                                            ...cur,
                                                            manualMatrix: {
                                                              ...(cur.manualMatrix || {}),
                                                              [art]: {
                                                                ...(cur.manualMatrix?.[art] || {}),
                                                                [sz]: v
                                                              }
                                                            }
                                                          }));
                                                        }}
                                                      />
                                                    </td>
                                                  );
                                                })}
                                                <td className="text-end fw-bold align-middle">{matrix.rows[art]?.total || 0}</td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                )}
                              </div>

                              {/* Separate Box Save Footer */}
                              <div className="d-flex align-items-center justify-content-between pt-2.5 mt-auto border-top">
                                <span className="fs-11 text-muted">Click Save to lock this colour box</span>
                                <div className="d-flex align-items-center gap-2">
                                  {cfg.mode === 'ratio' && matrix.articles.length > 0 && matrix.sizes.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const prefilledManual = { ...(cfg.manualMatrix || {}) };
                                        matrix.articles.forEach((art) => {
                                          prefilledManual[art] = { ...(prefilledManual[art] || {}) };
                                          matrix.sizes.forEach((sz) => {
                                            const v = matrix.rows[art]?.cells[sz];
                                            if (v !== null && v !== undefined) {
                                              prefilledManual[art][sz] = v;
                                            }
                                          });
                                        });
                                        updateCfg(buyer.id, col, (cur) => ({
                                          ...cur,
                                          mode: 'manual',
                                          manualMatrix: prefilledManual
                                        }));
                                      }}
                                      className="btn btn-sm btn-outline-primary fw-bold fs-12 px-3 py-1.5"
                                    >
                                      <i className="ti ti-edit me-1"></i>Edit
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleSaveColourCard(buyer.id, col)}
                                    className="btn btn-sm text-white fw-bold fs-12 px-3 py-1.5"
                                    style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                                  >
                                    <i className="ti ti-check me-1"></i>Save
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* 3. Consolidated Colour-Wise Order Summary */}
        {consolidatedSummary.colourOrder.length > 0 && (
          <div className="bg-white rounded-4 border shadow-2xs p-3 p-md-4 mb-3" style={{ borderColor: '#e2e8f0' }}>
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
              <div>
                <h5 className="mb-0 fw-bold text-dark fs-15">Consolidated Colour-Wise Order Summary</h5>
                <p className="mb-0 text-muted fs-11">Combined quantities across all buyers by colour</p>
              </div>
              {allSavedConsolidated && (
                <button
                  type="button"
                  onClick={() => setAllSavedConsolidated(false)}
                  className="btn btn-sm btn-light border fw-bold fs-12"
                >
                  <i className="ti ti-edit me-1"></i>Edit Buyer Setup
                </button>
              )}
            </div>

            <div className="row g-3">
              {consolidatedSummary.colourOrder.map(col => {
                const grp = consolidatedSummary.colourGroups[col];
                const orderedSizes = allKnownSizes.filter(sz => grp.sizesSet.has(sz));
                grp.sizesSet.forEach(sz => {
                  if (!orderedSizes.includes(sz)) orderedSizes.push(sz);
                });
                const isExpanded = Boolean(expandedFinalColours[col]);
                const dotColor = getColourDot(col, masterColors);

                return (
                  <div key={col} className="col-12 col-lg-6">
                    <div className="rounded-3 border bg-light p-3 h-100" style={{ borderColor: '#e2e8f0' }}>
                      <div className="d-flex align-items-center justify-content-between gap-2 mb-2.5">
                        <div className="d-flex align-items-center gap-2">
                          <span
                            className="rounded-circle d-inline-block flex-shrink-0"
                            style={{ width: '14px', height: '14px', backgroundColor: dotColor, border: '1px solid #cbd5e1' }}
                          />
                          <span className="fw-bold text-dark fs-14">{col}</span>
                          <span className="text-muted fs-11">
                            ({grp.buyerBreakdowns.map(bd => bd.buyerName).join(', ')})
                          </span>
                        </div>
                        {grp.buyerBreakdowns.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => setExpandedFinalColours(prev => ({ ...prev, [col]: !isExpanded }))}
                            className="btn btn-link btn-sm p-0 text-primary text-decoration-none fw-bold fs-11 d-inline-flex align-items-center gap-1"
                          >
                            <span>{isExpanded ? 'Hide Buyer Details' : 'Buyer Details'}</span>
                            <i className={`ti ${isExpanded ? 'ti-chevron-up' : 'ti-chevron-down'} fs-13`}></i>
                          </button>
                        ) : grp.buyerBreakdowns.length === 1 && (() => {
                          const singleBd = grp.buyerBreakdowns[0];
                          const singleTargetKey = `${singleBd.buyerId}::${col}`;
                          const isSingleInlineEditing = editingTarget === singleTargetKey;
                          return isSingleInlineEditing ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTarget(null);
                                showToast('Updated quantities');
                              }}
                              className="btn btn-sm btn-success px-2.5 py-0.5 fs-11 fw-bold"
                            >
                              Save
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                if (singleBd.cfg.mode === 'ratio') {
                                  handleSetEntryMode(singleBd.buyerId, col, 'manual');
                                }
                                setEditingTarget(singleTargetKey);
                              }}
                              className="btn btn-sm btn-white border fs-11 fw-bold px-2.5 py-0.5"
                            >
                              <i className="ti ti-pencil me-1"></i>Edit
                            </button>
                          );
                        })()}
                      </div>

                      <div className="table-responsive bg-white rounded-3 border mb-2">
                        <table className="table table-sm mb-0 fs-12">
                          <thead className="table-light">
                            <tr>
                              <th style={{ width: '34px' }} className="text-center" title="Select Main Article for Summary">Main</th>
                              <th>Article</th>
                              {orderedSizes.map(sz => <th key={sz} className="text-center">{sz}</th>)}
                              <th className="text-end">Total</th>
                            </tr>
                          </thead>
                          <tbody>
                            {grp.articlesOrder.map(art => {
                              const isMain = mainArticles.includes(art);
                              const isColLocked = !buyers.some(b =>
                                (b.colours || []).some(c => (c || '').trim() === col && !getCfg(b.id, col).isSaved)
                              );
                              return (
                                <tr key={art} style={isMain ? { backgroundColor: '#eef2ff' } : undefined}>
                                  <td className="text-center align-middle">
                                    <input
                                      type="checkbox"
                                      className="form-check-input m-0"
                                      checked={isMain}
                                      disabled={isColLocked}
                                      style={isMain ? { backgroundColor: '#2e37a4', borderColor: '#2e37a4', opacity: isColLocked ? 0.75 : 1 } : { borderColor: '#94a3b8' }}
                                      title={isColLocked ? 'Click Edit to change Main Article' : 'Select as Main Article'}
                                      onChange={() => setMainArticles(prev => prev.includes(art) ? [] : [art])}
                                    />
                                  </td>
                                  <td className="fw-bold">
                                    {art}
                                    {isMain && (
                                      <span className="badge ms-1.5 fs-10 fw-bold text-white" style={{ backgroundColor: '#2e37a4' }}>Main</span>
                                    )}
                                  </td>
                                  {orderedSizes.map(sz => {
                                    const singleBd = grp.buyerBreakdowns.length === 1 ? grp.buyerBreakdowns[0] : null;
                                    const isSingleInlineEditing = singleBd && editingTarget === `${singleBd.buyerId}::${col}`;
                                    const cellVal = grp.combinedRows[art]?.cells[sz];
                                    if (isSingleInlineEditing && cellVal !== undefined && singleBd.matrix.rows[art]?.cells[sz] !== null) {
                                      const raw = singleBd.cfg.manualMatrix?.[art]?.[sz];
                                      return (
                                        <td key={sz} className="text-center">
                                          <input
                                            type="number"
                                            min="0"
                                            className="form-control form-control-sm text-center fw-bold px-1 mx-auto"
                                            style={{ width: '48px', height: '24px', fontSize: '11px' }}
                                            value={raw === undefined ? '' : raw}
                                            onChange={(e) => {
                                              const nv = e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0);
                                              updateCfg(singleBd.buyerId, col, cur => ({
                                                ...cur,
                                                manualMatrix: {
                                                  ...(cur.manualMatrix || {}),
                                                  [art]: {
                                                    ...((cur.manualMatrix || {})[art] || {}),
                                                    [sz]: nv
                                                  }
                                                }
                                              }));
                                            }}
                                          />
                                        </td>
                                      );
                                    }
                                    return (
                                      <td key={sz} className="text-center">
                                        {cellVal === undefined ? '—' : cellVal}
                                      </td>
                                    );
                                  })}
                                  <td className="text-end fw-bold text-primary">{grp.combinedRows[art]?.total || 0}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {grp.buyerBreakdowns.length > 1 && isExpanded && (
                        <div className="d-flex flex-column gap-2">
                          {grp.buyerBreakdowns.map(bd => {
                            const targetKey = `${bd.buyerId}::${col}`;
                            const isInlineEditing = editingTarget === targetKey;
                            return (
                              <div key={bd.buyerId} className="bg-white rounded-3 border p-2">
                                <div className="d-flex align-items-center justify-content-between mb-1">
                                  <span className="fw-bold text-dark fs-12">{bd.buyerName}</span>
                                  {isInlineEditing ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingTarget(null);
                                        showToast('Updated quantities');
                                      }}
                                      className="btn btn-xs btn-success px-2 py-0.5 fs-11 fw-bold"
                                    >
                                      Save
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (bd.cfg.mode === 'ratio') {
                                          handleSetEntryMode(bd.buyerId, col, 'manual');
                                        }
                                        setEditingTarget(targetKey);
                                      }}
                                      className="btn btn-xs btn-light border px-2 py-0.5 fs-11 fw-bold"
                                    >
                                      <i className="ti ti-pencil me-1"></i>Edit
                                    </button>
                                  )}
                                </div>
                                <table className="table table-sm mb-0 fs-11">
                                  <thead>
                                    <tr className="text-muted">
                                      <th>Article</th>
                                      {bd.matrix.sizes.map(sz => <th key={sz} className="text-center">{sz}</th>)}
                                      <th className="text-end">Total</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {bd.matrix.articles.map(art => (
                                      <tr key={art}>
                                        <td className="fw-semibold">{art}</td>
                                        {bd.matrix.sizes.map(sz => {
                                          const v = bd.matrix.rows[art]?.cells[sz];
                                          if (v === null) return <td key={sz} className="text-center text-muted">—</td>;
                                          if (isInlineEditing) {
                                            const raw = bd.cfg.manualMatrix?.[art]?.[sz];
                                            return (
                                              <td key={sz} className="text-center">
                                                <input
                                                  type="number"
                                                  min="0"
                                                  className="form-control form-control-sm text-center fw-bold px-1 mx-auto"
                                                  style={{ width: '48px', height: '24px', fontSize: '11px' }}
                                                  value={raw === undefined ? '' : raw}
                                                  onChange={(e) => {
                                                    const nv = e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0);
                                                    updateCfg(bd.buyerId, col, cur => ({
                                                      ...cur,
                                                      manualMatrix: {
                                                        ...(cur.manualMatrix || {}),
                                                        [art]: {
                                                          ...(cur.manualMatrix?.[art] || {}),
                                                          [sz]: nv
                                                        }
                                                      }
                                                    }));
                                                  }}
                                                />
                                              </td>
                                            );
                                          }
                                          return <td key={sz} className="text-center">{v}</td>;
                                        })}
                                        <td className="text-end fw-bold">{bd.matrix.rows[art]?.total || 0}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ARTICLE DETAILS & FABRIC REQUIREMENTS (Moved to Step 1 end) */}
        {activeArticleNamesList.length > 0 && (
          <div className="mb-4">
            <div className="d-flex align-items-center justify-content-between mb-2.5">
              <h6 className="mb-0 fw-bold text-uppercase text-dark" style={{ fontSize: '12.5px', letterSpacing: '0.04em' }}>
                ARTICLE DETAILS ({activeArticleNamesList.length}):
              </h6>
            </div>
            <div className="row g-3">
              {activeArticleNamesList.map((artName, aIdx) => {
                const artCfg = getArticleDetail(artName, aIdx);
                const mArt = masterArticles.find(a => a.name.toLowerCase() === artName.trim().toLowerCase());
                const isMts = isMtsLengthArticle(mArt);
                return (
                  <div key={artName} className="col-12 col-md-6 col-xl-4">
                    <div className="bg-white rounded-4 border shadow-2xs p-3 h-100 d-flex flex-column justify-content-between" style={{ borderColor: '#e2e8f0' }}>
                      <div>
                        <div className="d-flex align-items-center justify-content-between mb-2.5 pb-2 border-bottom" style={{ borderColor: '#f1f5f9' }}>
                          <span className="fw-bold text-dark fs-14">
                            {artName} <span className="text-muted fw-semibold">#{aIdx + 1}</span>
                          </span>
                        </div>

                        <div className="row g-2 mb-2.5">
                          <div className="col-6">
                            <label className="form-label fs-11 fw-bold text-secondary mb-1">Article name</label>
                            <input
                              type="text"
                              className="form-control form-control-sm fw-semibold fs-12 bg-light"
                              value={artName}
                              readOnly
                              style={{ borderColor: '#cbd5e1', borderRadius: '8px' }}
                            />
                          </div>
                          <div className="col-6">
                            <label className="form-label fs-11 fw-bold text-secondary mb-1">
                              Length ({isMts ? 'mts' : 'in'})
                            </label>
                            <input
                              type="number"
                              min="0"
                              step={isMts ? '0.01' : '0.5'}
                              className="form-control form-control-sm fw-bold fs-12 bg-white"
                              placeholder="manual entry"
                              value={artCfg.avgLengthIn}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateArticleDetail(artName, aIdx, { avgLengthIn: val });
                              }}
                              style={{ borderColor: '#cbd5e1', borderRadius: '8px' }}
                            />
                          </div>
                        </div>

                        <div className="d-flex flex-column gap-2">
                          {(artCfg.roles || []).map((roleObj, rIdx) => {
                            const fqKey = `${aIdx}_${roleObj.id}`;
                            return (
                              <div key={roleObj.id || rIdx} className="p-2.5 rounded-3 bg-light border" style={{ borderColor: '#e2e8f0' }}>
                                <div className="d-flex align-items-center justify-content-between mb-1.5">
                                  <span className="fs-11 fw-bold text-dark">fabric {rIdx + 1}</span>
                                  <button
                                    type="button"
                                    className="btn btn-link btn-sm p-0 text-danger text-decoration-none fs-11 fw-semibold"
                                    onClick={() => {
                                      updateArticleDetail(artName, aIdx, cur => ({
                                        ...cur,
                                        roles: cur.roles.length <= 1
                                          ? [{ id: `role-${aIdx}-0-${Date.now()}`, role: '', quality: '', orderColors: [], colour: 'Self', process: '', isCustomQualityInput: false }]
                                          : cur.roles.filter((_, ri) => ri !== rIdx)
                                      }));
                                    }}
                                  >
                                    Remove
                                  </button>
                                </div>

                                <div className="row g-2 mb-2">
                                  <div className="col-5">
                                    <label className="form-label fs-10 fw-bold text-secondary mb-1">role</label>
                                    <SpellCheckInput
                                      className="form-control form-control-sm fs-12 bg-white"
                                      placeholder="manual entry"
                                      value={roleObj.role}
                                      extraWords={allColourPool}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        updateArticleDetail(artName, aIdx, cur => ({
                                          ...cur,
                                          roles: cur.roles.map((r, ri) => ri === rIdx ? { ...r, role: val } : r)
                                        }));
                                      }}
                                      style={{ borderColor: '#cbd5e1' }}
                                    />
                                  </div>
                                  <div className="col-7">
                                    <div className="d-flex align-items-center justify-content-between mb-1">
                                      <label className="form-label fs-10 fw-bold text-secondary mb-0">quality</label>
                                      <button
                                        type="button"
                                        className="btn btn-link btn-sm p-0 text-primary text-decoration-none fs-10 fw-bold"
                                        onClick={() => setFabricModalTarget({ artName, aIdx, rIdx })}
                                      >
                                        + New Fabric
                                      </button>
                                    </div>
                                    <select
                                      className="form-select form-select-sm fs-12 bg-white"
                                      value={roleObj.quality}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        updateArticleDetail(artName, aIdx, cur => ({
                                          ...cur,
                                          roles: cur.roles.map((r, ri) => ri === rIdx ? { ...r, quality: val } : r)
                                        }));
                                      }}
                                      style={{ borderColor: '#cbd5e1' }}
                                    >
                                      <option value="">select from list</option>
                                      {masterFabricsList.map((f, fIdx) => {
                                        const qName = f.qualityName || f.quality || f.name;
                                        return <option key={f.id || fIdx} value={qName}>{qName}</option>;
                                      })}
                                    </select>
                                  </div>
                                </div>

                                <div className="row g-2 mb-2">
                                  <div className="col-12 position-relative">
                                    <label className="form-label fs-10 fw-bold text-dark mb-1">
                                      article colour
                                    </label>
                                    <button
                                      type="button"
                                      className="form-select form-select-sm fs-12 bg-white text-start d-flex align-items-center flex-wrap gap-1"
                                      style={{ borderColor: (roleObj.orderColors && roleObj.orderColors.length > 0) ? '#2e37a4' : '#cbd5e1', minHeight: '31px' }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenOrderColourDropdown(prev => prev === fqKey ? null : fqKey);
                                      }}
                                    >
                                      {Array.isArray(roleObj.orderColors) && roleObj.orderColors.length > 0 ? (
                                        roleObj.orderColors.map(oc => (
                                          <span
                                            key={oc}
                                            className="badge d-inline-flex align-items-center gap-1 fs-10 fw-bold"
                                            style={{ backgroundColor: '#eef2ff', color: '#2e37a4', border: '1px solid #c7d2fe' }}
                                          >
                                            <span
                                              className="rounded-circle d-inline-block"
                                              style={{ width: '7px', height: '7px', backgroundColor: getColourDot(oc, masterColors) }}
                                            />
                                            {oc}
                                          </span>
                                        ))
                                      ) : (
                                        <span className="text-muted">Select order colour(s)...</span>
                                      )}
                                    </button>
                                    {openOrderColourDropdown === fqKey && (
                                      <div
                                        className="position-absolute start-0 mt-1 bg-white border rounded-3 shadow-lg p-2"
                                        style={{ zIndex: 1056, minWidth: '220px', borderColor: '#cbd5e1' }}
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <div className="fs-10 fw-bold text-secondary mb-1.5 px-1">Order Colours Placed</div>
                                        {allOrderColors.length === 0 ? (
                                          <div className="text-muted fs-11 text-center py-2">No order colours selected above</div>
                                        ) : (
                                          <div className="d-flex flex-column gap-1" style={{ maxHeight: '160px', overflowY: 'auto' }}>
                                            {allOrderColors.map(oc => {
                                              const currentList = Array.isArray(roleObj.orderColors) ? roleObj.orderColors : [];
                                              const isChecked = currentList.includes(oc);
                                              return (
                                                <button
                                                  key={oc}
                                                  type="button"
                                                  className={`btn btn-sm w-100 text-start justify-content-start fs-12 px-2 py-1 rounded-2 d-flex align-items-center gap-2 text-dark ${isChecked ? 'fw-bold' : 'btn-light border-0'}`}
                                                  style={isChecked ? { backgroundColor: '#eef2ff', color: '#0f172a' } : { color: '#0f172a' }}
                                                  onClick={() => {
                                                    const nextList = isChecked
                                                      ? currentList.filter(c => c !== oc)
                                                      : [...currentList, oc];
                                                    updateArticleDetail(artName, aIdx, cur => ({
                                                      ...cur,
                                                      roles: cur.roles.map((r, ri) => {
                                                        if (ri !== rIdx) return r;
                                                        const nextConfigs = { ...(r.colourConfigs || {}) };
                                                        if (!isChecked && !nextConfigs[oc]) {
                                                          nextConfigs[oc] = {
                                                            colour: (r.colour && r.colour !== 'Self') ? r.colour : 'Self',
                                                            process: r.process || ''
                                                          };
                                                        }
                                                        return { ...r, orderColors: nextList, colourConfigs: nextConfigs };
                                                      })
                                                    }));
                                                  }}
                                                >
                                                  <input
                                                    type="checkbox"
                                                    className="form-check-input m-0"
                                                    checked={isChecked}
                                                    readOnly
                                                    style={isChecked ? { backgroundColor: '#2e37a4', borderColor: '#2e37a4' } : undefined}
                                                  />
                                                  <span
                                                    className="rounded-circle flex-shrink-0 border"
                                                    style={{ width: '9px', height: '9px', backgroundColor: getColourDot(oc, masterColors) }}
                                                  />
                                                  <span className="text-truncate">{oc}</span>
                                                </button>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {Array.isArray(roleObj.orderColors) && roleObj.orderColors.length > 0 && (
                                  <div className="mt-2 pt-2 border-top" style={{ borderColor: '#e2e8f0' }}>
                                    <div className="row g-1.5 mb-1 px-0.5 align-items-center">
                                      <div className="col-3 overflow-hidden">
                                        <span className="fw-bold text-uppercase text-secondary text-truncate d-block" style={{ fontSize: '8.5px', letterSpacing: '0' }}>Art. Colour</span>
                                      </div>
                                      <div className="col-4 overflow-hidden">
                                        <span className="fw-bold text-uppercase text-secondary text-truncate d-block" style={{ fontSize: '8.5px', letterSpacing: '0' }}>Fabric Colour</span>
                                      </div>
                                      <div className="col-5 overflow-hidden">
                                        <span className="fw-bold text-uppercase text-secondary text-truncate d-block" style={{ fontSize: '8.5px', letterSpacing: '0' }}>First Process</span>
                                      </div>
                                    </div>
                                    <div className="d-flex flex-column gap-1.5">
                                      {roleObj.orderColors.map((oc) => {
                                        const rowCfg = roleObj.colourConfigs?.[oc] || {
                                          colour: (roleObj.colour && roleObj.colour !== 'Self') ? roleObj.colour : 'Self',
                                          process: roleObj.process || ''
                                        };
                                        const rowColKey = `${fqKey}__${oc}`;
                                        return (
                                          <div key={oc} className="row g-1.5 align-items-center">
                                            <div className="col-3">
                                              <div
                                                className="d-flex align-items-center gap-1 px-1.5 py-1 rounded-2 bg-white border fs-11 fw-semibold text-dark"
                                                style={{ borderColor: '#cbd5e1', minHeight: '31px' }}
                                              >
                                                <span
                                                  className="rounded-circle flex-shrink-0 border"
                                                  style={{ width: '7px', height: '7px', backgroundColor: getColourDot(oc, masterColors) }}
                                                />
                                                <span className="text-truncate">{oc}</span>
                                              </div>
                                            </div>
                                            <div className="col-4 position-relative">
                                              <button
                                                type="button"
                                                className="form-select form-select-sm fs-11 bg-white text-start d-flex align-items-center gap-1.5 px-2"
                                                style={{ borderColor: '#cbd5e1', minHeight: '31px' }}
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  setFabricColourSearch('');
                                                  setOpenFabricColourDropdown(prev => prev === rowColKey ? null : rowColKey);
                                                }}
                                              >
                                                {rowCfg.colour && rowCfg.colour !== 'Self' && (
                                                  <span
                                                    className="rounded-circle flex-shrink-0 border"
                                                    style={{ width: '8px', height: '8px', backgroundColor: getColourDot(rowCfg.colour, masterColors) }}
                                                  />
                                                )}
                                                <span className={`text-truncate ${rowCfg.colour && rowCfg.colour !== 'Self' ? 'text-dark fw-semibold' : 'text-muted'}`}>
                                                  {rowCfg.colour && rowCfg.colour !== 'Self' ? rowCfg.colour : 'Select'}
                                                </span>
                                              </button>
                                              {openFabricColourDropdown === rowColKey && (
                                                <div
                                                  className="position-absolute start-0 mt-1 bg-white border rounded-3 shadow-lg p-2"
                                                  style={{ zIndex: 1055, minWidth: '215px', borderColor: '#cbd5e1' }}
                                                  onClick={(e) => e.stopPropagation()}
                                                >
                                                  <div className="position-relative mb-1.5">
                                                    <i
                                                      className="ti ti-search text-muted"
                                                      style={{
                                                        position: 'absolute',
                                                        left: '9px',
                                                        top: '50%',
                                                        transform: 'translateY(-50%)',
                                                        fontSize: '12px',
                                                        pointerEvents: 'none'
                                                      }}
                                                    />
                                                    <input
                                                      type="text"
                                                      className="form-control form-control-sm fs-11"
                                                      style={{ paddingLeft: '28px' }}
                                                      placeholder="Search colour..."
                                                      value={fabricColourSearch}
                                                      onChange={(e) => setFabricColourSearch(e.target.value)}
                                                      autoFocus
                                                    />
                                                  </div>
                                                  <div style={{ maxHeight: '180px', overflowY: 'auto' }} className="d-flex flex-column gap-1">
                                                    {(() => {
                                                      const q = fabricColourSearch.trim().toLowerCase();
                                                      const masterOpts = allColourPool.filter(c => c.toLowerCase() !== 'self');
                                                      const filteredMaster = masterOpts.filter(c => !q || c.toLowerCase().includes(q));
                                                      if (filteredMaster.length === 0) {
                                                        return (
                                                          <div className="text-muted fs-11 text-center py-2">No matching colour</div>
                                                        );
                                                      }
                                                      return filteredMaster.map(cOpt => {
                                                        const isSelected = rowCfg.colour === cOpt;
                                                        return (
                                                          <button
                                                            key={cOpt}
                                                            type="button"
                                                            className={`btn btn-sm w-100 text-start justify-content-start fs-12 px-2 py-1 rounded-2 d-flex align-items-center gap-2 ${isSelected ? 'bg-primary text-white fw-bold' : 'btn-light border-0 text-dark'}`}
                                                            onClick={() => {
                                                              updateArticleDetail(artName, aIdx, cur => ({
                                                                ...cur,
                                                                roles: cur.roles.map((r, ri) => {
                                                                  if (ri !== rIdx) return r;
                                                                  const nextConfigs = {
                                                                    ...(r.colourConfigs || {}),
                                                                    [oc]: { ...(r.colourConfigs?.[oc] || {}), colour: cOpt }
                                                                  };
                                                                  return { ...r, colourConfigs: nextConfigs, colour: cOpt };
                                                                })
                                                              }));
                                                              setOpenFabricColourDropdown(null);
                                                              setFabricColourSearch('');
                                                            }}
                                                          >
                                                            <span
                                                              className="rounded-circle flex-shrink-0 border"
                                                              style={{ width: '9px', height: '9px', backgroundColor: getColourDot(cOpt, masterColors) }}
                                                            ></span>
                                                            <span className="text-truncate">{cOpt}</span>
                                                          </button>
                                                        );
                                                      });
                                                    })()}
                                                  </div>
                                                  <div className="pt-1.5 mt-1.5 border-top">
                                                    <button
                                                      type="button"
                                                      className="btn btn-sm w-100 text-white fs-11 fw-bold py-1 d-flex align-items-center justify-content-center gap-1"
                                                      style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                                                      onClick={() => {
                                                        setOpenFabricColourDropdown(null);
                                                        setFabricColourSearch('');
                                                        setColorModalTarget({ type: 'fabric', artName, aIdx, rIdx, orderColor: oc });
                                                      }}
                                                    >
                                                      <span>+ New Color</span>
                                                    </button>
                                                  </div>
                                                </div>
                                              )}
                                            </div>
                                            <div className="col-5">
                                              <ManageableSelect
                                                value={rowCfg.process || ''}
                                                storageKey="raindrop_user_vendor_types_v2"
                                                defaultOptions={STANDARD_VENDOR_TYPES.filter(t => t !== 'Other')}
                                                placeholder="Select"
                                                otherPlaceholder="Add new vendor type / process..."
                                                searchable={true}
                                                searchPlaceholder="Search vendor type..."
                                                usePortal={true}
                                                syncEventName="raindrop_vendor_types_updated"
                                                formatCustom={autoCapitalizeWords}
                                                style={{ minHeight: '31px', fontSize: '0.7rem', paddingTop: '0.2rem', paddingBottom: '0.2rem' }}
                                                onChange={(val) => {
                                                  updateArticleDetail(artName, aIdx, cur => ({
                                                    ...cur,
                                                    roles: cur.roles.map((r, ri) => {
                                                      if (ri !== rIdx) return r;
                                                      const nextConfigs = {
                                                        ...(r.colourConfigs || {}),
                                                        [oc]: { ...(r.colourConfigs?.[oc] || {}), process: val }
                                                      };
                                                      return { ...r, colourConfigs: nextConfigs, process: val };
                                                    })
                                                  }));
                                                }}
                                              />
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="pt-2 mt-2 border-top" style={{ borderColor: '#f1f5f9' }}>
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 text-primary text-decoration-none fw-bold fs-12"
                          onClick={() => {
                            updateArticleDetail(artName, aIdx, cur => ({
                              ...cur,
                              roles: [...cur.roles, { id: `role-${aIdx}-${cur.roles.length}-${Date.now()}`, role: '', quality: '', orderColors: [], colour: 'Self', process: '', isCustomQualityInput: false }]
                            }));
                          }}
                        >
                          + add another fabric
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Bottom Save Action Bar */}
        <div
          className="p-3 rounded-4 d-flex justify-content-between align-items-center flex-wrap gap-3 border bg-white shadow-sm"
          style={{ borderColor: '#c7d2fe' }}
        >
          <div className="d-flex align-items-center gap-2">
            <span
              className="badge rounded-pill px-3 py-2 fw-bold d-inline-flex align-items-center gap-1.5"
              style={{ backgroundColor: '#2e37a4', color: '#ffffff', fontSize: '13px' }}
            >
              <i className="ti ti-box fs-6"></i>
              <span>{grandTotalOrderPieces} pcs configured</span>
            </span>
            <span className="text-muted small">
              {buyers.length} buyer(s) &bull; {Object.keys(activeArticleTotals).length} article(s)
            </span>
          </div>

          <div className="d-flex gap-2 align-items-center">
            <button
              type="button"
              className="btn btn-outline-secondary rounded-3 px-3 py-2 fw-medium"
              data-local-back-confirm="true"
              onClick={handleAttemptBack}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn rounded-3 px-3 py-2 fw-semibold"
              style={{ border: '1.5px solid #2e37a4', color: '#2e37a4', backgroundColor: '#ffffff' }}
              onClick={() => handleFinalSave('Draft')}
            >
              <i className="ti ti-file-text me-1"></i> Save as Draft
            </button>
            <button
              type="button"
              className="btn text-white rounded-3 px-4 py-2 fw-semibold shadow-sm d-inline-flex align-items-center gap-1.5"
              style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
              onClick={() => handleFinalSave('Proceed')}
            >
              <i className="ti ti-check"></i>
              <span>Save &amp; Proceed to Next Step</span>
              <i className="ti ti-arrow-right"></i>
            </button>
          </div>
        </div>
      </div>

      {articleModalTarget && (
        <ArticleMasterView
          isInline={true}
          onCloseInline={() => setArticleModalTarget(null)}
          onSaveInline={(savedArticle) => {
            setMasterArticles(loadSyncedArticles());
            const artName = autoCapitalizeWords((savedArticle?.name || '').trim());
            if (artName && articleModalTarget) {
              updateCfg(articleModalTarget.buyerId, articleModalTarget.colour, cur => {
                const nextArts = cur.articles.includes(artName) ? cur.articles : [...cur.articles, artName];
                return { ...cur, articles: nextArts };
              });
              showToast(`Article "${artName}" added`);
            }
            setArticleModalTarget(null);
          }}
        />
      )}

      {fabricModalTarget && (
        <FabricMasterView
          fabrics={masterFabricsList}
          isInline={true}
          onCloseInline={(savedFabric) => {
            if (savedFabric) {
              try {
                const s = getStoredData('raindrop_fabrics_v1', null);
                if (Array.isArray(s)) setMasterFabricsList(s);
              } catch (e) { }
              const qName = savedFabric.qualityName || savedFabric.quality || savedFabric.name || '';
              if (qName) {
                updateArticleDetail(fabricModalTarget.artName, fabricModalTarget.aIdx, cur => ({
                  ...cur,
                  roles: cur.roles.map((r, ri) => ri === fabricModalTarget.rIdx ? { ...r, quality: qName } : r)
                }));
                showToast(`Fabric "${qName}" added`);
              }
            }
            setFabricModalTarget(null);
          }}
        />
      )}

      {colorModalTarget && (
        <AddColorModal
          initialColor={null}
          colors={getStoredColorsMaster()}
          isModalEditMode={true}
          onToggleEditMode={() => { }}
          onSave={(savedColor) => {
            if (!savedColor) return;
            const cleanHex = (savedColor.hex || savedColor.hexCode || '#000000').toUpperCase().trim();
            const cleanName = autoCapitalizeWords(String(savedColor.name || '').trim());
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
            setMasterColors(deduplicateColors(updatedList));
            if (colorModalTarget.type === 'fabric') {
              updateArticleDetail(colorModalTarget.artName, colorModalTarget.aIdx, cur => ({
                ...cur,
                roles: cur.roles.map((r, ri) => {
                  if (ri !== colorModalTarget.rIdx) return r;
                  if (colorModalTarget.orderColor) {
                    const nextConfigs = {
                      ...(r.colourConfigs || {}),
                      [colorModalTarget.orderColor]: {
                        ...(r.colourConfigs?.[colorModalTarget.orderColor] || {}),
                        colour: colorObj.name
                      }
                    };
                    return { ...r, colourConfigs: nextConfigs, colour: colorObj.name };
                  }
                  return { ...r, colour: colorObj.name };
                })
              }));
            } else {
              handleSelectBuyerColourSlot(colorModalTarget.buyerId, colorModalTarget.slotIdx, colorObj.name);
            }
            setColorModalTarget(null);
            setColourSlotSearch('');
            showToast(`Color "${colorObj.name}" added to Color Master`);
          }}
          onClose={() => setColorModalTarget(null)}
        />
      )}

      {newCustomerModal.open && (
        <CustomerMasterView
          isInline={true}
          onSaveInline={(newCust) => {
            const stored = getStoredData('erp_customers_v1', []) || [];
            setMasterCustomers(stored.length > 0 ? stored : [newCust]);
            if (newCustomerModal.buyerId !== null && newCust?.name) {
              handleBuyerNameChange(newCustomerModal.buyerId, newCust.name);
            }
            setNewCustomerModal({ open: false, buyerId: null });
            showToast(`Customer "${newCust?.name || ''}" saved to Customer Master`);
          }}
          onCloseInline={() => setNewCustomerModal({ open: false, buyerId: null })}
        />
      )}

      {showBackConfirmModal && (
        <div
          className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.5)', zIndex: 2100 }}
        >
          <div className="bg-white rounded-4 shadow-lg border p-4" style={{ maxWidth: '400px', width: '92%', borderColor: '#e2e8f0' }}>
            <div className="d-flex align-items-center gap-2.5 mb-2">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                style={{ width: '38px', height: '38px', backgroundColor: '#fef3c7', color: '#d97706' }}
              >
                <i className="ti ti-alert-triangle fs-20"></i>
              </div>
              <h5 className="mb-0 fw-bold text-dark fs-16">Do you want to go back?</h5>
            </div>
            <p className="text-muted fs-13 mb-4">
              You have unsaved changes on this page. Would you like to save your changes before leaving?
            </p>
            <div className="d-flex justify-content-end gap-2">
              <button
                type="button"
                className="btn btn-light border px-3 fw-semibold fs-13"
                onClick={() => {
                  setShowBackConfirmModal(false);
                  clearAllDirty();
                  setIsDirty(false);
                  if (onCancel) onCancel();
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn text-white px-3 fw-semibold fs-13"
                style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                onClick={() => {
                  const ok = handleFinalSave(editingOrder?.status === 'Confirmed' ? 'Confirmed' : 'Draft');
                  if (!ok) return;
                  setShowBackConfirmModal(false);
                  clearAllDirty();
                }}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          className="position-fixed bottom-0 end-0 m-4 px-4 py-2.5 rounded-3 bg-dark text-white fs-12 fw-bold shadow-lg"
          style={{ zIndex: 2000 }}
        >
          <i className="ti ti-circle-check text-success me-2"></i>
          {toastMsg}
        </div>
      )}
    </div>
  );
}
