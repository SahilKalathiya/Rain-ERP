import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  getStoredData,
  setStoredData,
  getStoredColorsMaster,
  setStoredColorsMaster,
  initialAccessoryMasters,
  getStoredAccessoriesMaster,
  getStoredAccessoryCategories,
  saveCustomAccessoryCategory,
  getStoredThreadSizes,
  getStoredThreadBrandColors
} from '../../data/salesOrderData';
import { initialVendors, initialPurchaseOrders, initialFabrics as procurementFabrics } from '../../data/procurementData';
import {
  GenericAccessoryPOModal,
  TasselPOModal,
  ThreadPOModal
} from './AccessoryPOModals';
import AccessoriesMasterView from '../Masters/AccessoriesMasterView';
import AddColorModal from '../Procurement/AddColorModal';
import SpellCheckInput from '../common/SpellCheckInput';
import { markDirty, clearDirty, clearAllDirty, registerSaveHandler } from '../../utils/unsavedChanges';
import { isUserAdmin, addApprovalSubmission } from '../../data/rbacData';
import {
  createEmptyChecklist,
  isChecklistComplete,
  updateOrderSampleChecklist
} from '../../data/merchandiserData';

const autoCapitalizeWords = (str) => {
  if (!str) return '';
  return str.replace(/\b\w/g, (char) => char.toUpperCase());
};

const FABRIC_COLOR_HEX_FALLBACK = {
  red: '#ef4444',
  blue: '#3b82f6',
  'navy blue': '#1e3a8a',
  'navye blue': '#1e3a8a',
  green: '#22c55e',
  yellow: '#facc15',
  black: '#0f172a',
  white: '#ffffff',
  'off white': '#f8fafc',
  offwhite: '#f8fafc',
  ivory: '#fffff0',
  maroon: '#800000',
  mustard: '#ca8a04',
  pink: '#ec4899',
  charcoal: '#333333',
  rust: '#b7410e',
  'pastel red': '#ff6961',
  'rama green': '#20b2aa',
  'sea green': '#2e8b57',
  teal: '#008080',
  wine: '#722f37',
  grey: '#64748b',
  gray: '#64748b',
  beige: '#f5f5dc',
  cream: '#fffdd0',
  orange: '#f97316',
  purple: '#9333ea'
};

const resolveFabricColorHex = (colorName, existingHex) => {
  const key = String(colorName || '').trim().toLowerCase();
  try {
    const masterCols = getStoredColorsMaster() || [];
    const m = masterCols.find(mc => (mc.name || '').trim().toLowerCase() === key);
    if (m?.hex || m?.hexCode) return m.hex || m.hexCode;
  } catch (e) { }
  if (FABRIC_COLOR_HEX_FALLBACK[key]) return FABRIC_COLOR_HEX_FALLBACK[key];
  if (existingHex && existingHex !== '#94a3b8' && existingHex !== '#6366f1') return existingHex;
  return '#64748b';
};

const isLightHexColor = (hex) => {
  const clean = String(hex || '').replace('#', '').trim();
  let r = 100, g = 116, b = 139;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  } else if (clean.length === 6) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  }
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62;
};

// Preset Master Fabrics with genuine fabric master properties
const DEFAULT_FABRICS = [];

export default function OrderDetailView({
  order,
  onBack,
  onEditSection,
  onTriggerProcurement,
  onNavigateToProcurement,
  onUpdateOrder
}) {
  useEffect(() => {
    // Keep user's scroll position without jumping
  }, []);

  const [confirmed, setConfirmed] = useState(
    order?.stage === 'Confirmed' || order?.status === 'Confirmed'
  );

  useEffect(() => {
    setConfirmed(order?.stage === 'Confirmed' || order?.status === 'Confirmed');
  }, [order?.id, order?.status, order?.stage]);
  const [photoType, setPhotoType] = useState('Reference');
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoFileName, setPhotoFileName] = useState('');
  const [photos, setPhotos] = useState(order?.photos || []);
  const [expandedArticles, setExpandedArticles] = useState({ 0: true, 1: true });
  const [editingLengthIdx, setEditingLengthIdx] = useState(null);
  const [tempLengthVal, setTempLengthVal] = useState('');
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  // Helper to calculate total pieces ordered by customers for a specific (Article, Color)
  const getCustomerPcs = useCallback((artName, colName) => {
    let sum = 0;
    if (Array.isArray(order?.customerOrders)) {
      const matchingArt = (order?.articles || []).find(a =>
        (a.name || '').trim().toLowerCase() === (artName || '').trim().toLowerCase() ||
        (a.id || '').trim().toLowerCase() === (artName || '').trim().toLowerCase()
      );
      const artId = matchingArt?.id || '';

      order.customerOrders.forEach(cust => {
        Object.entries(cust.sizeConfigs || {}).forEach(([key, cfg]) => {
          const kLow = key.toLowerCase();
          const aLow = (artName || '').toLowerCase();
          const cLow = (colName || '').toLowerCase();
          const matchesArt = (artId && key.startsWith(`${artId}_`)) || (aLow && kLow.includes(aLow));
          const matchesCol = (cLow === '' || kLow.endsWith(`_${cLow}`) || kLow.includes(cLow));

          if (matchesArt && matchesCol) {
            if (Array.isArray(cfg?.seriesConfigs)) {
              cfg.seriesConfigs.forEach(sc => {
                Object.values(sc.sizeQtys || {}).forEach(q => {
                  sum += parseInt(q, 10) || 0;
                });
              });
            } else if (cfg?.sizeQtys) {
              Object.values(cfg.sizeQtys || {}).forEach(q => {
                sum += parseInt(q, 10) || 0;
              });
            }
          }
        });
      });
    }
    return sum;
  }, [order]);

  // All colors present in this order
  const availableColorsList = useMemo(() => {
    const set = new Set();
    if (Array.isArray(order?.customerOrders)) {
      order.customerOrders.forEach(c => {
        (c.selectedColors || []).forEach(col => set.add(col));
      });
    }
    if (Array.isArray(order?.colors)) {
      order.colors.forEach(col => set.add(col));
    }
    if (set.size === 0) {
      set.add('Standard');
    }
    return Array.from(set);
  }, [order]);

  // Master Accessories Dynamic State (Sourced from Accessories Master)
  const [masterAccessories, setMasterAccessories] = useState(() => getStoredAccessoriesMaster());
  const [customAccessoryCategories, setCustomAccessoryCategories] = useState(() => getStoredAccessoryCategories());
  const [showNewAccessoryModal, setShowNewAccessoryModal] = useState(false);
  const [showNewCategoryModal, setShowNewCategoryModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryUnit, setNewCategoryUnit] = useState('PIECE');
  const [newCategoryError, setNewCategoryError] = useState('');

  useEffect(() => {
    const handleUpdate = () => {
      setMasterAccessories(getStoredAccessoriesMaster());
      setCustomAccessoryCategories(getStoredAccessoryCategories());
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

  // Master Fabrics Dynamic State (Sourced from Fabric Master)
  const [masterFabricsList, setMasterFabricsList] = useState(() => {
    try {
      const s = getStoredData('raindrop_fabrics_v1', null);
      if (Array.isArray(s)) return s;
    } catch (e) { }
    return procurementFabrics || [];
  });

  // Width Dropdown active article state
  const [activeWidthDropdown, setActiveWidthDropdown] = useState(null);

  // Article Details & Fabric Setup (Excel Step 2: Length + Fabric Role + Quality + Colour + First Process)
  const [articleSetupList, setArticleSetupList] = useState(() => {
    const arts = Array.isArray(order?.articles) ? order.articles : [];
    return arts.map((a, idx) => ({
      id: a.id || `ART-${idx + 1}`,
      name: a.name || `Article ${idx + 1}`,
      avgLengthIn: a.avgLength || a.avgGarmentLength || '',
      roles: Array.isArray(a.fabrics) && a.fabrics.length > 0
        ? a.fabrics.map((f, fi) => ({
          id: f.id || `role-${idx}-${fi}-${Date.now()}`,
          role: f.role || f.pieceLabel || '',
          quality: f.fabricQuality || f.fabricName || f.quality || '',
          orderColors: Array.isArray(f.orderColors) ? f.orderColors : undefined,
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
    }));
  });
  const [newFabricQualityInputs, setNewFabricQualityInputs] = useState({});

  useEffect(() => {
    const handleFabricsUpdate = () => {
      try {
        const s = getStoredData('raindrop_fabrics_v1', null);
        if (Array.isArray(s)) setMasterFabricsList(s);
      } catch (e) { }
    };
    const handleCloseWidthDropdown = () => {
      setActiveWidthDropdown(null);
      setOpenAccColorDropdown(null);
    };

    window.addEventListener('storage', handleFabricsUpdate);
    window.addEventListener('raindrop_fabrics_updated', handleFabricsUpdate);
    document.addEventListener('click', handleCloseWidthDropdown);
    return () => {
      window.removeEventListener('storage', handleFabricsUpdate);
      window.removeEventListener('raindrop_fabrics_updated', handleFabricsUpdate);
      document.removeEventListener('click', handleCloseWidthDropdown);
    };
  }, []);

  // Accessories BOM State
  const [selectedBomCustomer, setSelectedBomCustomer] = useState('');
  const bomCustomerName = selectedBomCustomer || order?.customerOrders?.[0]?.customerName || order?.customerName || 'Black Label';

  // Accessory PO Generation Modals State
  const [activePOModalCategory, setActivePOModalCategory] = useState(null);

  const [vendorsList] = useState(() => {
    try {
      const saved = localStorage.getItem('raindrop_vendors_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) { }
    return initialVendors;
  });

  const [orderPurchaseOrders, setOrderPurchaseOrders] = useState(() => {
    try {
      const saved = localStorage.getItem('raindrop_pos_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(p => p.orderId === order?.id || p.order_id === order?.id || p.orderNumber === order?.orderNumber);
        }
      }
    } catch (e) { }
    return [];
  });

  const [allocatedGarments, setAllocatedGarments] = useState(() => {
    const allocated = {};
    try {
      const saved = localStorage.getItem('raindrop_pos_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          parsed.forEach(po => {
            if ((po.orderId === order?.id || po.order_id === order?.id) && Array.isArray(po.items)) {
              po.items.forEach(it => {
                const key = `${it.accessory_id}__${it.order_article_id}`;
                allocated[key] = (allocated[key] || 0) + (it.no_of_garments || 0);
              });
            }
          });
        }
      }
    } catch (e) { }
    return allocated;
  });

  const handleSaveAccessoryPO = (newPO) => {
    setOrderPurchaseOrders(prev => [newPO, ...prev]);

    try {
      const saved = localStorage.getItem('raindrop_pos_v1');
      let currentList = [];
      if (saved) {
        currentList = JSON.parse(saved);
      } else {
        currentList = [...initialPurchaseOrders];
      }
      const updated = [newPO, ...currentList.filter(p => p.id !== newPO.id)];
      localStorage.setItem('raindrop_pos_v1', JSON.stringify(updated));
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('raindrop_pos_updated', { detail: newPO }));
    } catch (e) {
      console.error('Error saving PO to localStorage:', e);
    }

    setAllocatedGarments(prev => {
      const copy = { ...prev };
      if (Array.isArray(newPO.items)) {
        newPO.items.forEach(it => {
          const key = `${it.accessory_id}__${it.order_article_id}`;
          copy[key] = (copy[key] || 0) + (it.no_of_garments || 0);
        });
      }
      return copy;
    });

    const logText = `${newPO.po_type_display || newPO.poType || 'Accessory PO'} (${newPO.po_number || newPO.poNumber}) created for ₹${parseFloat(newPO.total_amount || 0).toFixed(2)}`;
    setOrderHistory(prev => [
      {
        date: new Date().toISOString(),
        dateFormatted: formatDateWithTime(new Date().toISOString()),
        text: logText
      },
      ...prev
    ]);

    setToastMessage(`Purchase Order ${newPO.po_number || newPO.poNumber} created successfully!`);
    setShowToast(true);
  };

  // Sourced directly from Fabric configuration or Fabric Master (Buffer % allowance per article fabric)
  const getArticleFabricBuffer = (articleName) => {
    const artNameClean = String(articleName || '').toLowerCase().trim();

    // 1. Check order.fabricConsumptions
    if (Array.isArray(order?.fabricConsumptions)) {
      const match = order.fabricConsumptions.find(fc => String(fc.articleName || fc.article || '').toLowerCase().trim() === artNameClean);
      if (match) {
        const raw = match.maxBuffer ?? match.bufferPercent ?? match.bufferPct;
        if (raw !== undefined && raw !== null && raw !== '') {
          const val = parseFloat(raw);
          if (!isNaN(val) && val >= 0) return val;
        }
      }
    }

    // 2. Check order.articles
    if (Array.isArray(order?.articles)) {
      const match = order.articles.find(a => String(a.name || a.articleName || '').toLowerCase().trim() === artNameClean);
      if (match) {
        if (Array.isArray(match.fabrics) && match.fabrics.length > 0) {
          for (const f of match.fabrics) {
            const fBuf = f.maxBuffer ?? f.bufferPercent ?? f.bufferPct;
            if (fBuf !== undefined && fBuf !== null && fBuf !== '') {
              const val = parseFloat(fBuf);
              if (!isNaN(val) && val >= 0) return val;
            }
          }
        }
        const raw = match.maxBuffer ?? match.bufferPercent ?? match.bufferPct;
        if (raw !== undefined && raw !== null && raw !== '') {
          const val = parseFloat(raw);
          if (!isNaN(val) && val >= 0) return val;
        }
      }
    }

    // 3. Check Fabric Master
    let allFabrics = Array.isArray(masterFabricsList) && masterFabricsList.length > 0 ? [...masterFabricsList] : [];
    try {
      const stored = getStoredData('raindrop_fabrics_v1', null);
      if (Array.isArray(stored) && stored.length > 0) {
        allFabrics = [...allFabrics, ...stored];
      }
    } catch (e) { }
    if (Array.isArray(procurementFabrics) && procurementFabrics.length > 0) {
      allFabrics = [...allFabrics, ...procurementFabrics];
    }
    const artObj = (order?.articles || []).find(a => String(a.name || a.articleName || '').toLowerCase().trim() === artNameClean);
    const fabQ = artObj?.fabricQuality || artObj?.fabrics?.[0]?.fabricQuality || '';
    if (fabQ) {
      const fqClean = String(fabQ).toLowerCase().trim();
      const matched = allFabrics.find(f => {
        const q = String(f.qualityName || f.quality_name || f.quality || f.name || '').toLowerCase().trim();
        return q && (q === fqClean || fqClean.includes(q) || q.includes(fqClean));
      });
      if (matched) {
        const raw = matched.maxBuffer ?? matched.bufferPercent ?? matched.buffer ?? matched.bufferPct;
        if (raw !== undefined && raw !== null && raw !== '') {
          const val = parseFloat(raw);
          if (!isNaN(val) && val >= 0) return val;
        }
      }
    }

    return 2;
  };

  const matchesCategory = (itemCat, tabCat) => {
    if (!tabCat || tabCat === 'All') return true;
    if (!itemCat) return false;
    if (itemCat === tabCat) return true;
    const normItem = String(itemCat).toLowerCase().replace(/s$/, '');
    const normTab = String(tabCat).toLowerCase().replace(/s$/, '');
    return normItem === normTab;
  };

  // Sourced directly from Accessories Master (Maximum Buffer % configured per accessory)
  const getAccessoryMasterBuffer = (item, currentArticle) => {
    if (item?.maxBuffer !== undefined && item?.maxBuffer !== null && item?.maxBuffer !== '') {
      const val = parseFloat(item.maxBuffer);
      if (!isNaN(val) && val >= 0) return val;
    }

    const catName = String(item?.category || '').toLowerCase().trim();
    const varName = String(item?.varietyName || item?.name || '').toLowerCase().trim();

    if (Array.isArray(masterAccessories) && masterAccessories.length > 0) {
      let matched = masterAccessories.find(m => {
        const mCat = String(m.category || '').toLowerCase().trim();
        const mName = String(m.name || '').toLowerCase().trim();
        const catMatch = !catName || mCat === catName || matchesCategory(mCat, catName);
        const nameMatch = mName && (mName === varName || varName.includes(mName) || mName.includes(varName));
        return catMatch && nameMatch;
      });

      if (!matched) {
        for (const m of masterAccessories) {
          if (Array.isArray(m.varieties)) {
            const vMatch = m.varieties.find(v => {
              const vName = String(v?.name || '').toLowerCase().trim();
              return vName && (vName === varName || varName.includes(vName) || vName.includes(varName));
            });
            if (vMatch) {
              const vBuf = vMatch.maxBuffer ?? vMatch.bufferPct ?? vMatch.buffer;
              if (vBuf !== undefined && vBuf !== null && vBuf !== '') {
                const val = parseFloat(vBuf);
                if (!isNaN(val) && val >= 0) return val;
              }
              matched = m;
              break;
            }
          }
        }
      }

      if (!matched && varName) {
        matched = masterAccessories.find(m => {
          const mName = String(m.name || '').toLowerCase().trim();
          return mName && (mName === varName || varName.includes(mName));
        });
      }

      if (!matched && catName) {
        matched = masterAccessories.find(m => {
          const mCat = String(m.category || '').toLowerCase().trim();
          return mCat && (mCat === catName || matchesCategory(mCat, catName));
        });
      }

      if (matched) {
        const raw = matched.maxBuffer ?? matched.bufferPercent ?? matched.bufferPct ?? matched.buffer;
        if (raw !== undefined && raw !== null && raw !== '') {
          const val = parseFloat(raw);
          if (!isNaN(val) && val >= 0) return val;
        }
      }
    }

    const fabBuf = getArticleFabricBuffer(currentArticle);
    return (fabBuf !== undefined && fabBuf !== null && !isNaN(fabBuf)) ? fabBuf : 10;
  };

  // Helper to dynamically resolve available colors from item and Accessories Master
  const getItemAvailableColors = (accItem) => {
    if (Array.isArray(accItem?.colors) && accItem.colors.length > 0) {
      return accItem.colors;
    }
    const targetName = (accItem?.varietyName || accItem?.name || '').toLowerCase().trim();
    const match = (masterAccessories || []).find(m => {
      const mName = (m.name || '').toLowerCase().trim();
      if (!mName) return false;
      return mName === targetName || targetName.startsWith(mName) || targetName.includes(mName);
    });
    if (match) {
      const cols = (match.buttonColorsList && match.buttonColorsList.length > 0)
        ? match.buttonColorsList
        : (match.buttonColors ? match.buttonColors.split(',').map(s => s.trim()).filter(Boolean) : (match.colors?.length ? match.colors : (match.color ? [match.color] : [])));
      if (cols.length > 0) return cols;
    }
    // Also check all items under matching category in masterAccessories
    const itemCat = (accItem?.category || '').toLowerCase();
    const isButton = itemCat.includes('button');
    if (isButton) {
      const allBtnCols = new Set();
      (masterAccessories || [])
        .filter(m => (m.category || '').toLowerCase().includes('button'))
        .forEach(m => {
          const cols = (m.buttonColorsList && m.buttonColorsList.length > 0)
            ? m.buttonColorsList
            : (m.buttonColors ? m.buttonColors.split(',').map(s => s.trim()).filter(Boolean) : (m.colors?.length ? m.colors : (m.color ? [m.color] : [])));
          cols.forEach(c => allBtnCols.add(c));
        });
      return Array.from(allBtnCols);
    }
    // Fallback to Color Master
    const masterCols = getStoredColorsMaster() || [];
    return masterCols
      .filter(c => c && c.name && c.active !== false)
      .map(c => c.name.trim())
      .filter(Boolean);
  };

  // Helper to dynamically resolve available sizes from item and Accessories Master
  const getItemAvailableSizes = (accItem) => {
    const normalizeSizes = (arr) => Array.from(new Set(
      (arr || [])
        .flatMap(s => String(s || '').split(',').map(x => x.trim()).filter(Boolean))
    ));
    if (Array.isArray(accItem?.sizes) && accItem.sizes.length > 0) {
      return normalizeSizes(accItem.sizes);
    }
    const targetName = (accItem?.varietyName || accItem?.name || '').toLowerCase().trim();
    const match = (masterAccessories || []).find(m => {
      const mName = (m.name || '').toLowerCase().trim();
      if (!mName) return false;
      return mName === targetName || targetName.startsWith(mName) || targetName.includes(mName);
    });
    if (match) {
      const szs = (match.buttonSizesList && match.buttonSizesList.length > 0)
        ? match.buttonSizesList
        : (match.buttonSizes ? match.buttonSizes.split(',').map(s => s.trim()).filter(Boolean) : (match.variants?.length ? match.variants : (match.sizes?.length ? match.sizes : (match.size ? [match.size] : []))));
      const cleanSzs = normalizeSizes(szs);
      if (cleanSzs.length > 0) return cleanSzs;
    }
    const itemCat = (accItem?.category || '').toLowerCase();
    const isButton = itemCat.includes('button');
    if (isButton) {
      const allBtnSizes = new Set();
      (masterAccessories || [])
        .filter(m => (m.category || '').toLowerCase().includes('button'))
        .forEach(m => {
          const szs = (m.buttonSizesList && m.buttonSizesList.length > 0)
            ? m.buttonSizesList
            : (m.buttonSizes ? m.buttonSizes.split(',').map(s => s.trim()).filter(Boolean) : (m.variants?.length ? m.variants : (m.sizes?.length ? m.sizes : (m.size ? [m.size] : []))));
          szs.forEach(s => allBtnSizes.add(s));
        });
      if (allBtnSizes.size > 0) return Array.from(allBtnSizes);
    }
    return [];
  };

  const CATEGORY_METADATA = {
    'Buttons': { name: 'Buttons', icon: 'ti ti-circle-dot', iconColor: '#475569', bgColor: '#f1f5f9', poBtnText: 'Button PO', poBtnColor: '#2563eb', defaultUnit: 'PCS' },
    'Lace': { name: 'Lace', icon: 'ti ti-cut', iconColor: '#2563eb', bgColor: '#eff6ff', poBtnText: 'Lace PO', poBtnColor: '#9333ea', defaultUnit: 'METER' },
    'Tassels': { name: 'Tassels', icon: 'ti ti-archive', iconColor: '#ea580c', bgColor: '#fff7ed', poBtnText: 'Tassel PO', poBtnColor: '#ea580c', defaultUnit: 'PIECE' },
    'Thread': { name: 'Thread', icon: 'ti ti-needle-thread', iconColor: '#0284c7', bgColor: '#f0f9ff', poBtnText: 'Thread PO', poBtnColor: '#ef4444', defaultUnit: 'METER' },
    'Dori': { name: 'Dori', icon: 'ti ti-wave-sine', iconColor: '#9333ea', bgColor: '#faf5ff', poBtnText: 'Dori PO', poBtnColor: '#0d9488', defaultUnit: 'METER' },
    'Elastic': { name: 'Elastic', icon: 'ti ti-arrows-horizontal', iconColor: '#0284c7', bgColor: '#e0f2fe', poBtnText: 'Elastic PO', poBtnColor: '#0284c7', defaultUnit: 'METER' },
    'Beads & Sequins': { name: 'Beads & Sequins', icon: 'ti ti-sparkles', iconColor: '#ea580c', bgColor: '#fef3c7', poBtnText: 'Beads/Sequins PO', poBtnColor: '#db2777', defaultUnit: 'PIECE' },
    'Hook': { name: 'Hook', icon: 'ti ti-anchor', iconColor: '#0d9488', bgColor: '#f0fdf4', poBtnText: 'Hook PO', poBtnColor: '#0d9488', defaultUnit: 'PCS' },
    'Zipper': { name: 'Zipper', icon: 'ti ti-link', iconColor: '#4f46e5', bgColor: '#eef2ff', poBtnText: 'Zipper PO', poBtnColor: '#4f46e5', defaultUnit: 'PCS' },
    'Label': { name: 'Label', icon: 'ti ti-tag', iconColor: '#b45309', bgColor: '#fefce8', poBtnText: 'Label PO', poBtnColor: '#b45309', defaultUnit: 'PCS' },
    'Packaging': { name: 'Packaging', icon: 'ti ti-package', iconColor: '#0369a1', bgColor: '#f0f9ff', poBtnText: 'Packaging PO', poBtnColor: '#0369a1', defaultUnit: 'PCS' },
    'Other': { name: 'Other', icon: 'ti ti-paperclip', iconColor: '#64748b', bgColor: '#f8fafc', poBtnText: 'Accessory PO', poBtnColor: '#64748b', defaultUnit: 'PIECE' }
  };

  const ACCESSORY_CATEGORIES = useMemo(() => {
    const defaultOrder = [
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

    const allCatNames = [];
    defaultOrder.forEach(cat => {
      if (masterAccessories.some(m => matchesCategory(m.category, cat))) {
        allCatNames.push(cat);
      }
    });
    masterAccessories.forEach(m => {
      if (m.category && !allCatNames.some(existing => matchesCategory(m.category, existing))) {
        allCatNames.push(m.category);
      }
    });

    return allCatNames.map(catName => {
      const customMetaObj = (customAccessoryCategories || []).find(c => {
        const cname = (typeof c === 'string' ? c : c?.name || '').trim();
        return cname && matchesCategory(cname, catName);
      });
      const meta = CATEGORY_METADATA[catName] || Object.entries(CATEGORY_METADATA).find(([k]) => matchesCategory(k, catName))?.[1] || {
        name: catName,
        icon: (typeof customMetaObj === 'object' && customMetaObj?.icon) || 'ti ti-tag',
        iconColor: '#2e37a4',
        bgColor: '#eef2ff',
        poBtnText: `${catName} PO`,
        poBtnColor: '#2e37a4',
        defaultUnit: (typeof customMetaObj === 'object' && customMetaObj?.defaultUnit) || 'PIECE'
      };

      const inCat = masterAccessories.filter(m => matchesCategory(m.category, catName));
      const varieties = [];

      inCat.forEach(m => {
        // 1. Explicit varieties in master
        if (Array.isArray(m.varieties) && m.varieties.length > 0) {
          m.varieties.forEach(v => {
            if (v?.name && !varieties.some(x => x.name.toLowerCase() === v.name.toLowerCase())) {
              const sizes = v.sizes || (v.size ? [v.size] : (m.buttonSizes ? m.buttonSizes.split(',').map(s => s.trim()).filter(Boolean) : []));
              const colors = v.colors || (m.buttonColors ? m.buttonColors.split(',').map(s => s.trim()).filter(Boolean) : (m.colors || []));
              varieties.push({
                name: v.name,
                hasSizes: sizes.length > 0,
                sizes: sizes,
                colors: colors,
                defaultSize: '',
                defaultColor: '',
                defaultPlacement: '',
                defaultReqPerPc: '',
                type: v.type || m.source || '',
                unit: m.unit || meta.defaultUnit,
                maxBuffer: v.maxBuffer !== undefined ? v.maxBuffer : m.maxBuffer
              });
            }
          });
        }

        // 2. Formatted variety with size/color, or fallback to base accessory name (1 pill per master item)
        const hasColor = Boolean(m.color);
        const hasSize = Boolean(m.size);
        const parsedSizes = (m.buttonSizesList && m.buttonSizesList.length > 0)
          ? m.buttonSizesList
          : (m.buttonSizes ? m.buttonSizes.split(',').map(s => s.trim()).filter(Boolean) : (m.variants?.length ? m.variants : (m.sizes?.length ? m.sizes : (m.laceSizesList?.length ? m.laceSizesList : (m.laceSize ? m.laceSize.split(',').map(s => s.trim()).filter(Boolean) : (m.size ? String(m.size).split(',').map(s => s.trim()).filter(Boolean) : []))))));
        const parsedColors = (m.buttonColorsList && m.buttonColorsList.length > 0)
          ? m.buttonColorsList
          : (m.buttonColors ? m.buttonColors.split(',').map(s => s.trim()).filter(Boolean) : (m.colors?.length ? m.colors : (m.color ? [m.color] : [])));
        if (hasColor || hasSize) {
          const formattedLabel = `${m.name}${hasColor ? ` (${m.color})` : ''}`;
          if (!varieties.some(x => x.name.toLowerCase() === formattedLabel.toLowerCase())) {
            varieties.push({
              name: formattedLabel,
              baseName: m.name,
              hasSizes: parsedSizes.length > 0,
              sizes: parsedSizes,
              colors: parsedColors,
              defaultSize: '',
              defaultColor: '',
              defaultPlacement: '',
              defaultReqPerPc: '',
              type: m.subType || m.source || '',
              unit: m.unit || meta.defaultUnit,
              maxBuffer: m.maxBuffer
            });
          }
        } else if (m.name && m.name.toLowerCase() !== catName.toLowerCase()) {
          if (!varieties.some(x => x.name.toLowerCase() === m.name.toLowerCase())) {
            varieties.push({
              name: m.name,
              baseName: m.name,
              hasSizes: parsedSizes.length > 0,
              sizes: parsedSizes,
              colors: parsedColors,
              defaultSize: '',
              defaultColor: '',
              defaultPlacement: '',
              defaultReqPerPc: '',
              type: m.subType || m.source || '',
              unit: m.unit || meta.defaultUnit,
              maxBuffer: m.maxBuffer
            });
          }
        }
      });

      // No dummy/fallback variety pushed: only display varieties that genuinely exist in Accessories Master

      return {
        id: catName,
        name: meta.name,
        icon: meta.icon,
        iconColor: meta.iconColor,
        bgColor: meta.bgColor,
        poBtnText: meta.poBtnText,
        poBtnColor: meta.poBtnColor,
        defaultUnit: meta.defaultUnit,
        varieties
      };
    });
  }, [masterAccessories, customAccessoryCategories]);

  const getAccessoryMasterMaxShrinkage = (item) => {
    if (!item) return null;
    const directRaw = item.maxShrinkage ?? item.defaultShrinkage;
    if (directRaw !== undefined && directRaw !== null && directRaw !== '') {
      const val = parseFloat(directRaw);
      if (!isNaN(val) && val >= 0) return val;
    }
    const targetName = (item.varietyName || item.name || '').toLowerCase().trim();
    const targetCat = (item.category || '').toLowerCase().trim();
    const extractShrink = (m) => {
      if (!m) return null;
      const raw = m.defaultShrinkage ?? m.maxShrinkage ?? m.shrinkage ?? m.shrinkagePct;
      if (raw !== undefined && raw !== null && raw !== '') {
        const val = parseFloat(raw);
        if (!isNaN(val) && val >= 0) return val;
      }
      return null;
    };
    if (targetName) {
      const exact = (masterAccessories || []).find(m => (m.name || '').toLowerCase().trim() === targetName);
      const exactVal = extractShrink(exact);
      if (exactVal !== null) return exactVal;
      const partial = (masterAccessories || []).find(m => {
        const mName = (m.name || '').toLowerCase().trim();
        return mName && (targetName.startsWith(mName) || targetName.includes(mName) || mName.includes(targetName));
      });
      const partialVal = extractShrink(partial);
      if (partialVal !== null) return partialVal;
    }
    if (targetCat) {
      const catMatch = (masterAccessories || []).find(m => matchesCategory(m.category, targetCat) && extractShrink(m) !== null);
      const catVal = extractShrink(catMatch);
      if (catVal !== null) return catVal;
    }
    return null;
  };

  const hasAccessoryValues = (acc) => {
    if (!acc || typeof acc !== 'object') return false;
    const hasField = (obj) => {
      if (!obj) return false;
      const req = String(obj.reqPerPc ?? obj.reqPerPiece ?? '').trim();
      const extra = String(obj.extraPerPack ?? '').trim();
      return Boolean(
        (req && req !== '0') ||
        (extra && extra !== '0') ||
        String(obj.placement || '').trim() ||
        String(obj.accessoryColor || '').trim() ||
        String(obj.size || '').trim() ||
        String(obj.brandName || '').trim() ||
        String(obj.quality || '').trim() ||
        String(obj.threadNo || '').trim() ||
        String(obj.dyedRate || '').trim() ||
        String(obj.shrinkPct || '').trim() ||
        String(obj.lines || '').trim()
      );
    };
    if (hasField(acc)) return true;
    if (acc.articleRows && typeof acc.articleRows === 'object') {
      return Object.values(acc.articleRows).some(
        rows => Array.isArray(rows) && rows.some(r => hasField(r))
      );
    }
    return false;
  };

  const [addedAccessories, setAddedAccessories] = useState(() => {
    if (Array.isArray(order?.accessories) && order.accessories.length > 0) {
      const flattened = [];
      order.accessories.forEach((acc, aIdx) => {
        if (Array.isArray(acc.rows) && acc.rows.length > 0) {
          acc.rows.forEach((r, rIdx) => {
            const rawPlacement = r.placement || '';
            const rawColor = r.accessoryColor || '';
            const rawSize = r.size || '';
            const rawReq = r.reqPerPiece ?? r.reqPerPc ?? '';
            const rawExtra = r.extraPerPack ?? '';
            const defaultBuf = getAccessoryMasterBuffer({ ...acc, ...r }, r.article || acc.article || 'Kurta');
            const hasUserEdited = r._userEditedBuffer === true;
            const resBuf = (r.bufferPct !== undefined && r.bufferPct !== null && r.bufferPct !== '' && hasUserEdited)
              ? r.bufferPct
              : '';
            flattened.push({
              id: `acc_${acc.category || 'acc'}_${aIdx}_${rIdx}`,
              category: acc.category || 'Buttons',
              varietyName: acc.varietyName || 'Standard',
              unit: acc.unit || 'PCS',
              article: r.article || 'Kurta',
              articleColor: r.articleColor || 'Charcoal (100)',
              totalQty: r.totalGarments || order?.totalGarments || 100,
              placement: (rawPlacement === 'Front Placket' || rawPlacement === 'Front..') ? '' : rawPlacement,
              accessoryColor: (rawColor === 'Natural' || rawColor === 'Gold' || rawColor === 'Natural Brown' || rawColor === 'Pearl White' || rawColor === '—') ? '' : rawColor,
              size: (rawSize === '18L' || rawSize === '—') ? '' : rawSize,
              source: (r.source === 'Ready Made' && (!rawReq || String(rawReq) === '5')) ? '' : (r.source || ''),
              reqPerPc: (String(rawReq) === '5' || String(rawReq) === '0') ? '' : String(rawReq),
              extraPerPack: (String(rawExtra) === '0' || String(rawExtra) === '10') ? '' : String(rawExtra),
              bufferPct: resBuf,
              total: r.totalQuantity || '0.0'
            });
          });
        } else {
          const rawPlacement = acc.placement || '';
          const rawColor = acc.accessoryColor || '';
          const rawSize = acc.size || '';
          const rawReq = acc.reqPerPiece ?? acc.reqPerPc ?? '';
          const rawExtra = acc.extraPerPack ?? '';
          const defaultBuf = getAccessoryMasterBuffer(acc, acc.article || 'Kurta');
          const hasUserEdited = acc._userEditedBuffer === true;
          const resBuf = (acc.bufferPct !== undefined && acc.bufferPct !== null && acc.bufferPct !== '' && hasUserEdited)
            ? acc.bufferPct
            : '';
          flattened.push({
            ...acc,
            placement: (rawPlacement === 'Front Placket' || rawPlacement === 'Front..') ? '' : rawPlacement,
            accessoryColor: (rawColor === 'Natural' || rawColor === 'Gold' || rawColor === 'Natural Brown' || rawColor === 'Pearl White' || rawColor === '—') ? '' : rawColor,
            size: (rawSize === '18L' || rawSize === '—') ? '' : rawSize,
            source: (acc.source === 'Ready Made' && (!rawReq || String(rawReq) === '5')) ? '' : (acc.source || ''),
            reqPerPc: (String(rawReq) === '5' || String(rawReq) === '0') ? '' : String(rawReq),
            extraPerPack: (String(rawExtra) === '0' || String(rawExtra) === '10') ? '' : String(rawExtra),
            bufferPct: resBuf
          });
        }
      });
      return flattened.map(item => {
        let nextItem = item;
        if (item.articleRows && typeof item.articleRows === 'object') {
          const cleanRows = {};
          Object.entries(item.articleRows).forEach(([art, rList]) => {
            if (Array.isArray(rList)) {
              const seen = new Set();
              cleanRows[art] = rList.filter(r => {
                const raw = (r.articleColor || '').trim();
                const base = raw.replace(/\s*\(\d+\s*pcs\)/i, '').trim().toLowerCase();
                const key = base || raw.toLowerCase();
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
              });
            }
          });
          nextItem = { ...item, articleRows: cleanRows };
        }
        return {
          ...nextItem,
          isSaved: nextItem.isSaved === true || (nextItem.isSaved !== false && hasAccessoryValues(nextItem))
        };
      }).filter(item => item.isSaved === true || hasAccessoryValues(item));
    }
    return [];
  });

  const totalButtonQty = useMemo(() => {
    let sum = 0;
    (addedAccessories || []).forEach((acc) => {
      const cat = (acc.category || '').toLowerCase();
      if (cat.includes('button')) {
        if (acc.articleRows && typeof acc.articleRows === 'object') {
          Object.entries(acc.articleRows).forEach(([artName, rows]) => {
            if (Array.isArray(rows)) {
              const defaultBuf = getArticleFabricBuffer(artName);
              rows.forEach(r => {
                const reqVal = parseFloat(r.reqPerPc) || 0;
                const packInput = r.extraPerPack !== undefined && r.extraPerPack !== null ? String(r.extraPerPack).trim() : '';
                const packNum = parseFloat(packInput);
                const packVal = (!isNaN(packNum) && packNum >= 0) ? packNum : 0;
                const bufVal = (r.bufferPct !== undefined && r.bufferPct !== null && r.bufferPct !== '')
                  ? (parseFloat(r.bufferPct) || 0)
                  : 0;
                const artPcs = parseFloat(r.totalQty) || 0;
                const reqQty = artPcs * reqVal;
                const packQty = artPcs * packVal;
                const baseCalc = reqQty + packQty;
                const bufQty = (baseCalc * bufVal) / 100;
                sum += (baseCalc + bufQty);
              });
            }
          });
        } else {
          const directTotal = parseFloat(acc.total || acc.totalQuantity || 0);
          if (!isNaN(directTotal) && directTotal > 0) {
            sum += directTotal;
          } else {
            const req = parseFloat(acc.reqPerPc || acc.reqPerPiece || 0);
            const gQty = parseFloat(acc.totalQty || acc.totalGarments || 0);
            if (!isNaN(req) && !isNaN(gQty)) {
              sum += req * gQty;
            }
          }
        }
      }
    });
    return Math.round(sum);
  }, [addedAccessories]);

  const [accessorySearchQuery, setAccessorySearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('');
  const [selectedCategories, setSelectedCategories] = useState(() => {
    const cats = [];
    (addedAccessories || []).forEach(a => {
      if (!a?.isSaved) return;
      const c = a?.category;
      if (!c) return;
      const matched = ACCESSORY_CATEGORIES.find(cat => matchesCategory(c, cat.id));
      const catId = matched ? matched.id : c;
      if (catId && !cats.includes(catId)) cats.push(catId);
    });
    return cats;
  });
  const [selectedBomArticle, setSelectedBomArticle] = useState('');
  const [editingAccessoryIds, setEditingAccessoryIds] = useState(() => {
    const initial = {};
    (addedAccessories || []).forEach(item => {
      if (item?.id && !item.isSaved) {
        initial[item.id] = true;
      }
    });
    return initial;
  });

  const formatDateWithTime = (dateStr) => {
    if (!dateStr) return '13 Oct 2026, 10:25 am';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const day = d.getDate();
      const month = months[d.getMonth()];
      const year = d.getFullYear();
      let hours = d.getHours();
      const mins = String(d.getMinutes()).padStart(2, '0');
      const ampm = hours >= 12 ? 'pm' : 'am';
      hours = hours % 12 || 12;
      return `${day} ${month} ${year}, ${hours}:${mins} ${ampm}`;
    } catch (e) {
      return dateStr;
    }
  };

  const [orderHistory, setOrderHistory] = useState(() => {
    if (Array.isArray(order?.history) && order.history.length > 0) {
      return order.history;
    }
    const orderDate = order?.orderDate || order?.createdAt || new Date().toISOString();
    return [
      {
        date: orderDate,
        dateFormatted: formatDateWithTime(orderDate),
        text: 'Order saved (Saksham Garg (Merchandiser))'
      }
    ];
  });

  // Extract all articles across order (ensures Kurta, Plazo, etc. are always available)
  const orderArticles = useMemo(() => {
    const list = [];
    const seen = new Set();
    const addArt = (name, extra = {}) => {
      const trimmed = (name || '').trim();
      if (trimmed && !seen.has(trimmed.toLowerCase())) {
        seen.add(trimmed.toLowerCase());
        list.push({
          id: extra.id || `ART-${seen.size}`,
          name: trimmed,
          ...extra
        });
      }
    };

    if (Array.isArray(order?.articles)) {
      order.articles.forEach(a => addArt(a.name || a.articleName, a));
    }
    if (Array.isArray(order?.fabricConsumptions)) {
      order.fabricConsumptions.forEach(fc => addArt(fc.articleName || fc.article));
    }
    if ((order?.customerOrders || []).length === 0 && (Number(order?.totalGarments) || 0) === 0) {
      const hasRealArt = list.some(a => (Number(a.totalPieces) || 0) > 0);
      if (!hasRealArt) return [];
    }
    return list;
  }, [order]);

  const activeCategoryObj = useMemo(() => {
    if (!activeCategory) return null;
    return ACCESSORY_CATEGORIES.find(c => matchesCategory(c.id, activeCategory)) || null;
  }, [ACCESSORY_CATEGORIES, activeCategory]);

  const activeCategoryObjs = useMemo(() => {
    if (!selectedCategories || selectedCategories.length === 0) return [];
    return ACCESSORY_CATEGORIES.filter(c => selectedCategories.some(cid => matchesCategory(cid, c.id)));
  }, [ACCESSORY_CATEGORIES, selectedCategories]);


  const availableArticleColors = useMemo(() => {
    const cols = [];
    (order?.customerOrders || []).forEach(co => {
      (co.selectedColors || []).forEach(c => {
        if (!cols.includes(c)) cols.push(c);
      });
    });
    if (cols.length === 0 && Array.isArray(order?.fabricConsumptions)) {
      order.fabricConsumptions.forEach(fc => {
        if (fc.colorName && !cols.includes(fc.colorName)) cols.push(fc.colorName);
      });
    }
    return cols.length > 0 ? cols : ['Red'];
  }, [order]);

  const [popoverState, setPopoverState] = useState(null);
  const popoverTimerRef = React.useRef(null);
  const [openAccColorDropdown, setOpenAccColorDropdown] = useState(null);
  const accColorTriggerRef = React.useRef(null);
  const [accColorSearch, setAccColorSearch] = useState('');
  const [accColorModalTarget, setAccColorModalTarget] = useState(null);
  const [masterColorsList, setMasterColorsList] = useState(() => getStoredColorsMaster() || []);

  useEffect(() => {
    if (!openAccColorDropdown) return;
    const updatePos = () => {
      const el = accColorTriggerRef.current;
      if (!el || !el.isConnected) return;
      const rect = el.getBoundingClientRect();
      const popH = 260;
      const showAbove = window.innerHeight - rect.bottom < popH && rect.top > popH;
      const nextTop = showAbove ? (rect.top - popH) : (rect.bottom + 4);
      const nextLeft = Math.min(Math.max(8, rect.left), window.innerWidth - 252);
      setOpenAccColorDropdown(prev => {
        if (!prev) return null;
        if (prev.top === nextTop && prev.left === nextLeft) return prev;
        return { ...prev, top: nextTop, left: nextLeft };
      });
    };
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('resize', updatePos);
    };
  }, [Boolean(openAccColorDropdown)]);

  const getAccColorHex = (name) => {
    const clean = String(name || '').trim().toLowerCase();
    if (!clean) return '#cbd5e1';
    const found = (masterColorsList || []).find(c => (c.name || '').trim().toLowerCase() === clean);
    if (found?.hex || found?.hexCode) return found.hex || found.hexCode;
    return '#94a3b8';
  };
  const [cardSelectedArticles, setCardSelectedArticles] = useState({});
  const [hasDetailUnsavedChanges, setHasDetailUnsavedChanges] = useState(false);
  const [showDetailBackConfirm, setShowDetailBackConfirm] = useState(false);
  const detailInitialMountRef = React.useRef(true);

  useEffect(() => {
    if (hasDetailUnsavedChanges) {
      markDirty('order-detail');
    } else {
      clearDirty('order-detail');
    }
  }, [hasDetailUnsavedChanges]);

  useEffect(() => () => clearDirty('order-detail'), []);

  const detailSaveHandlerRef = React.useRef(null);
  useEffect(() => {
    return registerSaveHandler(() => detailSaveHandlerRef.current?.());
  }, []);

  const handleAttemptDetailBack = () => {
    if (hasDetailUnsavedChanges) {
      setShowDetailBackConfirm(true);
    } else if (onBack) {
      onBack();
    }
  };

  const getCardSelectedArticles = (item) => {
    let raw = [];
    if (cardSelectedArticles[item?.id] && Array.isArray(cardSelectedArticles[item?.id])) {
      raw = cardSelectedArticles[item?.id];
    } else if (Array.isArray(item?.selectedArticles) && item.selectedArticles.length > 0) {
      raw = item.selectedArticles;
    } else if (item?.activeArticle) {
      raw = [item.activeArticle];
    } else {
      raw = [orderArticles[0]?.name || 'Kurta'];
    }
    const seen = new Set();
    const result = [];
    for (const art of raw) {
      const lower = (art || '').trim().toLowerCase();
      if (lower && !seen.has(lower)) {
        seen.add(lower);
        result.push(art);
      }
    }
    return result.length > 0 ? result : [orderArticles[0]?.name || 'Kurta'];
  };

  const handleToggleCardArticle = (itemId, articleName) => {
    const item = addedAccessories.find(a => a.id === itemId);
    const current = getCardSelectedArticles(item);
    const exists = current.some(a => a.toLowerCase() === articleName.toLowerCase());

    let nextSelected = [];
    if (exists) {
      if (current.length === 1) {
        return; // maintain at least one article selected
      }
      nextSelected = current.filter(a => a.toLowerCase() !== articleName.toLowerCase());
    } else {
      nextSelected = orderArticles
        .map(a => a.name)
        .filter(name => {
          if (name.toLowerCase() === articleName.toLowerCase()) return true;
          return current.some(a => a.toLowerCase() === name.toLowerCase());
        });
      if (!nextSelected.some(a => a.toLowerCase() === articleName.toLowerCase())) {
        nextSelected.push(articleName);
      }
    }

    setCardSelectedArticles(prev => ({
      ...prev,
      [itemId]: nextSelected
    }));

    setAddedAccessories(prev => prev.map(a => {
      if (a.id === itemId) {
        return {
          ...a,
          selectedArticles: nextSelected,
          activeArticle: nextSelected[0] || 'Kurta'
        };
      }
      return a;
    }));
  };

  const getArticleColorOptions = (articleName) => {
    const fcRows = (order?.fabricConsumptions || []).filter(fc =>
      (fc.articleName || fc.article || '').toLowerCase().trim() === (articleName || '').toLowerCase().trim()
    );
    if (fcRows.length > 0) {
      // Group by colorName so entries are strictly according to article & colour, NOT per fabric!
      const colorMap = new Map();
      fcRows.forEach(r => {
        const cName = (r.colorName || 'Standard').trim();
        const key = cName.toLowerCase();
        if (!colorMap.has(key)) {
          const rawPcs = (r.pcs !== undefined && r.pcs !== null && r.pcs !== '')
            ? parseInt(r.pcs, 10)
            : (order?.totalGarments || 0);
          const pcsVal = isNaN(rawPcs) ? 0 : rawPcs;
          colorMap.set(key, {
            color: cName,
            qty: pcsVal,
            display: `${cName} (${pcsVal} pcs)`
          });
        }
      });
      const uniqueColors = Array.from(colorMap.values());
      if (uniqueColors.length > 0) {
        return uniqueColors;
      }
    }

    const colors = [];
    (order?.customerOrders || []).forEach(co => {
      (co.selectedColors || []).forEach(c => {
        if (!colors.includes(c)) colors.push(c);
      });
    });
    const fallbackColors = colors.length > 0 ? colors : (order?.id ? ['Standard'] : ['Charcoal', 'Green']);
    const artObj = (orderArticles || []).find(a => (a.name || '').toLowerCase() === (articleName || '').toLowerCase()) ||
      (order?.articles || []).find(a => (a.name || '').toLowerCase() === (articleName || '').toLowerCase());
    const totalArtQty = (artObj?.totalPieces !== undefined && artObj?.totalPieces !== null) ? Number(artObj.totalPieces) : (Number(order?.totalGarments) || 0);
    const qtyPerColor = fallbackColors.length > 0 ? Math.round(totalArtQty / fallbackColors.length) : 0;

    return fallbackColors.map(c => ({
      color: c,
      qty: qtyPerColor,
      display: `${c} (${qtyPerColor} pcs)`
    }));
  };

  const getCardArticleRows = (item, articleName) => {
    const colorOpts = getArticleColorOptions(articleName);
    const artObj = (orderArticles || []).find(a => (a.name || '').toLowerCase() === (articleName || '').toLowerCase()) ||
      (order?.articles || []).find(a => (a.name || '').toLowerCase() === (articleName || '').toLowerCase());
    const totalArtQty = (artObj?.totalPieces !== undefined && artObj?.totalPieces !== null) ? Number(artObj.totalPieces) : (Number(order?.totalGarments) || 0);
    const totalAllQty = colorOpts.reduce((sum, co) => sum + (parseFloat(co.qty) || 0), 0) || totalArtQty;

    const defaultBuffer = getAccessoryMasterBuffer(item, articleName);

    if (item.articleRows && Array.isArray(item.articleRows[articleName]) && item.articleRows[articleName].length > 0) {
      // Group rows by article color: sum garment pcs when multiple rows share the same color,
      // while preserving underlying _mergedRows so changing color back splits them again.
      const byKey = new Map();
      const deduped = [];
      item.articleRows[articleName].forEach(r => {
        const raw = (r.articleColor || '').trim();
        const base = raw.replace(/\s*\(\d+\s*pcs\)/i, '').trim().toLowerCase();
        const key = base || raw.toLowerCase();
        const matchedOpt = colorOpts.find(co => co.color.toLowerCase() === key || co.display.toLowerCase() === raw.toLowerCase());
        const hasUserEdited = r._userEditedBuffer === true;
        const resolvedBuffer = (r.bufferPct !== undefined && r.bufferPct !== null && r.bufferPct !== '' && hasUserEdited)
          ? r.bufferPct
          : '';
        const rowQty = matchedOpt ? (Number(matchedOpt.qty) || 0) : (key === 'all colours' ? totalAllQty : (Number(r.totalQty) || 0));
        const normalizedRow = {
          ...r,
          bufferPct: resolvedBuffer,
          totalQty: rowQty
        };

        if (!byKey.has(key)) {
          const entry = {
            ...normalizedRow,
            _mergedRows: [normalizedRow]
          };
          byKey.set(key, entry);
          deduped.push(entry);
        } else {
          const existing = byKey.get(key);
          existing.totalQty = (Number(existing.totalQty) || 0) + rowQty;
          existing._mergedRows.push(normalizedRow);
        }
      });
      if (deduped.length > 0) {
        return deduped;
      }
    }

    const initialRows = colorOpts.map((co, idx) => ({
      id: `row_${articleName}_${idx}`,
      articleColor: co.display,
      totalQty: co.qty,
      placement: item.placement || '',
      accessoryColor: item.accessoryColor || '',
      size: item.size || '',
      source: item.source || '',
      fabricColor: (item.fabricColor && item.fabricColor !== '—') ? item.fabricColor : '',
      reqPerPc: item.reqPerPc || '',
      extraPerPack: item.extraPerPack || '',
      bufferPct: (item.bufferPct !== undefined && item.bufferPct !== '' && item._userEditedBuffer) ? item.bufferPct : '',
      dyedRate: item.dyedRate || '',
      shrinkPct: item.shrinkPct || '',
      lines: item.lines || ''
    }));
    return initialRows.length > 0 ? initialRows : [
      {
        id: `row_${articleName}_0`,
        articleColor: 'All colours',
        totalQty: totalAllQty,
        placement: '',
        accessoryColor: '',
        size: '',
        source: '',
        fabricColor: '',
        reqPerPc: '',
        extraPerPack: '',
        bufferPct: ''
      }
    ];
  };

  const handleUpdateCardRowField = (itemId, articleName, rowIndex, field, value) => {
    let finalValue = value;
    if (field === 'bufferPct') {
      if (value !== '' && value !== null && value !== undefined) {
        const num = parseFloat(value);
        if (!isNaN(num)) {
          const targetItem = addedAccessories.find(a => a.id === itemId);
          const maxAllowed = getAccessoryMasterBuffer(targetItem, articleName);
          if (num > maxAllowed) {
            finalValue = String(maxAllowed);
          } else if (num < 0) {
            finalValue = '0';
          } else {
            finalValue = value;
          }
        }
      }
    }

    setAddedAccessories(prev => prev.map(item => {
      if (item.id !== itemId) return item;

      const currentRows = getCardArticleRows(item, articleName);
      const targetRow = currentRows[rowIndex];
      const isAllColoursRow = targetRow?.articleColor === 'All colours';

      const updatedRows = currentRows.map((r, rIdx) => {
        if (rIdx === rowIndex) {
          const custom = { ...(r.customized || {}) };
          if (rIdx > 0 && !isAllColoursRow) {
            const topVal = currentRows[0]?.[field];
            if (finalValue === topVal) {
              delete custom[field];
            } else {
              custom[field] = true;
            }
          }
          const updatedSubRows = Array.isArray(r._mergedRows)
            ? r._mergedRows.map(sr => ({
              ...sr,
              [field]: finalValue,
              ...(field === 'bufferPct' ? { _userEditedBuffer: true } : {}),
              customized: custom
            }))
            : undefined;
          return {
            ...r,
            [field]: finalValue,
            ...(field === 'bufferPct' ? { _userEditedBuffer: true } : {}),
            customized: custom,
            ...(updatedSubRows ? { _mergedRows: updatedSubRows } : {})
          };
        }

        if (isAllColoursRow) {
          const updatedSubRows = Array.isArray(r._mergedRows)
            ? r._mergedRows.map(sr => ({
              ...sr,
              [field]: finalValue,
              ...(field === 'bufferPct' ? { _userEditedBuffer: true } : {})
            }))
            : undefined;
          return {
            ...r,
            [field]: finalValue,
            ...(field === 'bufferPct' ? { _userEditedBuffer: true } : {}),
            ...(updatedSubRows ? { _mergedRows: updatedSubRows } : {})
          };
        }

        return r;
      });

      const flattenedRows = updatedRows.flatMap(r => {
        if (Array.isArray(r._mergedRows) && r._mergedRows.length > 0) {
          return r._mergedRows.map(({ _mergedRows, ...rest }) => rest);
        }
        const { _mergedRows, ...rest } = r;
        return [rest];
      });

      const newArticleRows = {
        ...(item.articleRows || {}),
        [articleName]: flattenedRows
      };

      return {
        ...item,
        articleRows: newArticleRows,
        placement: updatedRows[0]?.placement || item.placement,
        accessoryColor: updatedRows[0]?.accessoryColor || item.accessoryColor,
        source: updatedRows[0]?.source || item.source,
        fabricColor: updatedRows[0]?.fabricColor || item.fabricColor,
        reqPerPc: updatedRows[0]?.reqPerPc || item.reqPerPc,
        extraPerPack: updatedRows[0]?.extraPerPack || item.extraPerPack,
        bufferPct: updatedRows[0]?.bufferPct || item.bufferPct
      };
    }));
  };

  const handleUpdateCardRowArticleColor = (itemId, articleName, rowIndex, newColorDisplay) => {
    setAddedAccessories(prev => prev.map(item => {
      if (item.id !== itemId) return item;

      const currentRows = getCardArticleRows(item, articleName);
      const colorOpts = getArticleColorOptions(articleName);
      const artObj = (orderArticles || []).find(a => (a.name || '').toLowerCase() === (articleName || '').toLowerCase()) ||
        (order?.articles || []).find(a => (a.name || '').toLowerCase() === (articleName || '').toLowerCase());
      const totalArtQty = (artObj?.totalPieces !== undefined && artObj?.totalPieces !== null) ? Number(artObj.totalPieces) : (Number(order?.totalGarments) || 0);
      const totalAllQty = colorOpts.reduce((sum, co) => sum + (parseFloat(co.qty) || 0), 0) || totalArtQty;

      const updatedRows = currentRows.flatMap((r, rIdx) => {
        if (rIdx !== rowIndex) {
          if (Array.isArray(r._mergedRows) && r._mergedRows.length > 0) {
            return r._mergedRows.map(({ _mergedRows, ...rest }) => rest);
          }
          const { _mergedRows, ...rest } = r;
          return [rest];
        }

        const matchedOpt = colorOpts.find(co => co.display === newColorDisplay);
        const resolvedQty = newColorDisplay === 'All colours' ? totalAllQty : (matchedOpt?.qty || 100);

        if (Array.isArray(r._mergedRows) && r._mergedRows.length > 1) {
          const [firstSub, ...restSubs] = r._mergedRows;
          const updatedFirst = {
            ...firstSub,
            articleColor: newColorDisplay,
            totalQty: resolvedQty
          };
          return [updatedFirst, ...restSubs].map(({ _mergedRows, ...rest }) => rest);
        }

        const { _mergedRows, ...rest } = r;
        return [{
          ...rest,
          articleColor: newColorDisplay,
          totalQty: resolvedQty
        }];
      });

      return {
        ...item,
        articleRows: {
          ...(item.articleRows || {}),
          [articleName]: updatedRows
        }
      };
    }));
  };

  const handleAddMultipleAccessories = (catId, varName, count = 1) => {
    const catObj = ACCESSORY_CATEGORIES.find(c => matchesCategory(c.id, catId));
    const varObj = catObj?.varieties?.find(v => v.name.toLowerCase() === (varName || '').toLowerCase()) || catObj?.varieties?.[0];
    const resolvedVarName = varName || varObj?.name || 'Coconut';
    const existingForVar = addedAccessories.filter(a => matchesCategory(a.category, catId) && a.varietyName === resolvedVarName);
    const startNum = existingForVar.length + 1;

    const targetArticle = selectedBomArticle || orderArticles[0]?.name || 'Kurta';
    const resolvedSizes = (varObj?.sizes && varObj.sizes.length > 0) ? varObj.sizes : [];
    const resolvedColors = (varObj?.colors && varObj.colors.length > 0) ? varObj.colors : [];
    const initialSize = '';
    const initialColor = '';

    const newItems = [];
    const newEditingIds = {};

    for (let i = 0; i < count; i++) {
      const instNum = startNum + i;
      const itemId = `acc_${catId}_${Date.now()}_${i}_${Math.floor(Math.random() * 1000)}`;

      const initialArticleRows = {};
      orderArticles.forEach(art => {
        const colorOpts = getArticleColorOptions(art.name);
        const defaultBuffer = getAccessoryMasterBuffer({ category: catId, varietyName: resolvedVarName, ...varObj }, art.name);
        initialArticleRows[art.name] = colorOpts.map((co, cIdx) => ({
          id: `row_${art.name}_${cIdx}`,
          articleColor: co.display,
          totalQty: co.qty,
          placement: '',
          accessoryColor: initialColor,
          size: initialSize,
          source: varObj?.type || '',
          fabricColor: '',
          reqPerPc: '',
          extraPerPack: '',
          bufferPct: '',
          dyedRate: '',
          shrinkPct: '',
          shrinkagePct: '',
          lines: ''
        }));
      });

      newItems.push({
        id: itemId,
        category: catId,
        varietyName: resolvedVarName,
        configIndex: instNum,
        unit: varObj?.unit || catObj?.defaultUnit || 'PCS',
        activeArticle: targetArticle,
        selectedArticles: [targetArticle],
        hasSizes: resolvedSizes.length > 0,
        sizes: resolvedSizes,
        colors: resolvedColors,
        articleRows: initialArticleRows,
        placement: '',
        accessoryColor: initialColor,
        size: initialSize,
        source: varObj?.type || '',
        fabricColor: '',
        reqPerPc: '',
        extraPerPack: '',
        bufferPct: '',
        total: '0.0',
        isSaved: false
      });

      newEditingIds[itemId] = true;
    }

    setAddedAccessories(prev => [...prev, ...newItems]);
    setEditingAccessoryIds(prev => ({ ...prev, ...newEditingIds }));
    setToastMessage(`Added ${count}x "${resolvedVarName}"!`);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2500);
  };

  const handleDirectAddAccessory = (catId, varName, articleName) => {
    handleAddMultipleAccessories(catId, varName, 1);
  };

  const handleUpdateItemField = (itemId, field, value) => {
    setAddedAccessories(prev => prev.map(item => {
      if (item.id === itemId) {
        return { ...item, [field]: value };
      }
      return item;
    }));
  };

  const handleDeleteItem = (itemId) => {
    const currentScroll = typeof window !== 'undefined' ? window.scrollY : 0;
    const remaining = addedAccessories.filter(item => item.id !== itemId);
    setAddedAccessories(remaining);
    setEditingAccessoryIds(prev => {
      const copy = { ...prev };
      delete copy[itemId];
      return copy;
    });

    const updatedOrder = {
      ...order,
      accessories: remaining
    };
    const saved = getStoredData('erp_sales_orders_v1', []);
    const updated = [updatedOrder, ...saved.filter(o => o.id !== updatedOrder.id)];
    setStoredData('erp_sales_orders_v1', updated);
    syncLinkedProcessPOsWithOrder(updatedOrder);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new Event('erp_orders_updated'));
      window.dispatchEvent(new CustomEvent('erp_sales_order_updated', { detail: updatedOrder }));
    }

    if (onUpdateOrder) {
      onUpdateOrder(updatedOrder);
    }

    setToastMessage('Accessory removed');
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);

    if (typeof window !== 'undefined') {
      requestAnimationFrame(() => {
        window.scrollTo({ top: currentScroll, behavior: 'instant' });
      });
    }
  };

  const handleSaveItem = (item) => {
    setHasDetailUnsavedChanges(false);
    const currentScroll = typeof window !== 'undefined' ? window.scrollY : 0;
    setEditingAccessoryIds(prev => ({ ...prev, [item.id]: false }));

    const nextAccessories = addedAccessories.map(a =>
      a.id === item.id ? { ...a, isSaved: true } : a
    );
    setAddedAccessories(nextAccessories);

    const updatedOrder = {
      ...order,
      accessories: nextAccessories
    };
    const saved = getStoredData('erp_sales_orders_v1', []);
    const updated = [updatedOrder, ...saved.filter(o => o.id !== updatedOrder.id)];
    setStoredData('erp_sales_orders_v1', updated);
    syncLinkedProcessPOsWithOrder(updatedOrder);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new Event('erp_orders_updated'));
      window.dispatchEvent(new CustomEvent('erp_sales_order_updated', { detail: updatedOrder }));
    }

    if (onUpdateOrder) {
      onUpdateOrder(updatedOrder);
    }

    setToastMessage(`"${item.varietyName || item.category}" saved successfully!`);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2000);

    if (typeof window !== 'undefined') {
      requestAnimationFrame(() => {
        window.scrollTo({ top: currentScroll, behavior: 'instant' });
      });
    }
  };

  const syncLinkedProcessPOsWithOrder = (updatedOrder) => {
    if (!updatedOrder?.id) return;
    try {
      const rawKey = localStorage.getItem('erp_process_pos_v1') ? 'erp_process_pos_v1' : (localStorage.getItem('erp_process_pos') ? 'erp_process_pos' : 'erp_process_pos_v1');
      const storedPOs = JSON.parse(localStorage.getItem(rawKey) || '[]');
      if (!Array.isArray(storedPOs) || storedPOs.length === 0) return;

      const consList = Array.isArray(updatedOrder.fabricConsumptions) ? updatedOrder.fabricConsumptions : [];
      const wRates = (updatedOrder.widthDyedRates && typeof updatedOrder.widthDyedRates === 'object') ? updatedOrder.widthDyedRates : {};
      const gPoW = (updatedOrder.groupPoWidths && typeof updatedOrder.groupPoWidths === 'object') ? updatedOrder.groupPoWidths : {};
      const artSrc = (updatedOrder.articleSourcing && typeof updatedOrder.articleSourcing === 'object') ? updatedOrder.articleSourcing : {};

      let anyPoChanged = false;
      const nextPOs = storedPOs.map((po) => {
        const isLinked = po.linked_sales_order_id === updatedOrder.id ||
          (Array.isArray(po.linked_sales_order_ids) && po.linked_sales_order_ids.includes(updatedOrder.id));
        if (!isLinked || po.status === 'Cancelled' || !Array.isArray(po.items)) return po;

        let poChanged = false;
        const nextItems = po.items.map((it) => {
          const itArt = String(it.article_name || '').trim().toLowerCase();
          const itFab = String(it.fabric_name || '').trim().toLowerCase();
          const itCol = String(it.color_name || '').trim().toLowerCase();

          const matchedFc = consList.find((fc) => {
            const fcArt = String(fc.articleName || fc.article || '').trim().toLowerCase();
            const fcFab = String(fc.fabricQuality || fc.fabric || '').trim().toLowerCase();
            const fcCol = String(fc.colorName || fc.color || '').trim().toLowerCase();
            return (!itArt || fcArt === itArt) && (!itFab || fcFab === itFab) && (!itCol || fcCol === itCol);
          });
          if (!matchedFc) return it;

          const artName = matchedFc.articleName || matchedFc.article || it.article_name || '';
          const fabName = matchedFc.fabricQuality || matchedFc.fabric || it.fabric_name || '';
          const roleName = matchedFc.role || '';
          const shrink = parseFloat(matchedFc.shrinkPct || matchedFc.shrinkage || it.shrinkage_percent || 4.0) || 0;
          const isDyedSrc = String(artSrc[artName] || matchedFc.source || '').toLowerCase().includes('dyed');

          const poKeyExact = `${artName}___${fabName}___${roleName}`;
          const poKeyFuzzy = Object.keys(gPoW).find(k => k.toLowerCase().startsWith(`${artName.toLowerCase()}___${fabName.toLowerCase()}`));
          const rawPoWs = gPoW[poKeyExact] || (poKeyFuzzy ? gPoW[poKeyFuzzy] : null);
          const poWidths = Array.isArray(rawPoWs)
            ? rawPoWs.map(w => String(w).replace(/"/g, '').trim()).filter(w => w && w !== '—' && w !== '-')
            : (rawPoWs && rawPoWs !== '—' && rawPoWs !== '-' ? [String(rawPoWs).replace(/"/g, '').trim()] : (Array.isArray(it.po_widths) ? it.po_widths : []));

          const nextWidthConsMap = {};
          poWidths.forEach((wClean) => {
            const rateKey = Object.keys(wRates).find((rk) => {
              const parts = rk.split('___');
              const rArt = (parts[0] || '').trim().toLowerCase();
              const rFab = (parts[1] || '').trim().toLowerCase();
              const rW = (parts[3] || '').replace(/"/g, '').trim().toLowerCase();
              return rArt === artName.toLowerCase() && (!fabName || rFab === fabName.toLowerCase()) && rW === wClean.toLowerCase();
            });
            const dyedVal = rateKey ? (parseFloat(wRates[rateKey]) || 0) : 0;
            if (dyedVal > 0) {
              nextWidthConsMap[wClean] = isDyedSrc ? Number(dyedVal.toFixed(2)) : Number((dyedVal * (1 + shrink / 100)).toFixed(2));
            }
          });

          const curW = String(it.width || '').split(',')[0].replace(/"/g, '').trim();
          const targetW = (poWidths.length > 0 && !poWidths.includes(curW)) ? poWidths[0] : curW;
          const nextCons = nextWidthConsMap[targetW] || it.consumption_per_piece;
          const qMeters = parseFloat(it.quantity_meters) || 0;
          const nextPcs = (qMeters > 0 && nextCons > 0) ? Math.floor(qMeters / nextCons) : it.quantity_pieces;

          poChanged = true;
          return {
            ...it,
            width: targetW || it.width,
            po_widths: poWidths.length > 0 ? poWidths : it.po_widths,
            width_cons_map: Object.keys(nextWidthConsMap).length > 0 ? nextWidthConsMap : it.width_cons_map,
            consumption_per_piece: nextCons,
            shrinkage_percent: shrink,
            quantity_pieces: nextPcs
          };
        });

        if (!poChanged) return po;
        anyPoChanged = true;
        const totPcs = nextItems.reduce((s, x) => s + (parseInt(x.quantity_pieces, 10) || 0), 0);
        return { ...po, items: nextItems, total_pieces: totPcs };
      });

      if (anyPoChanged) {
        localStorage.setItem(rawKey, JSON.stringify(nextPOs));
        if (rawKey === 'erp_process_pos_v1') {
          localStorage.setItem('erp_process_pos', JSON.stringify(nextPOs));
        }
        window.dispatchEvent(new Event('erp_process_pos_updated'));
      }
    } catch (e) { }
  };

  const handleSaveFullOrder = (status, skipRedirect = false) => {
    setHasDetailUnsavedChanges(false);
    const isDraft = status === 'Draft';
    const isAdvanced = ['In Production', 'Completed'].includes(order?.status);
    const newStatus = isDraft ? 'Draft' : (isAdvanced ? order.status : 'Confirmed');
    const newStage = isDraft ? 'Draft' : (isAdvanced ? (order.stage || order.status) : 'Confirmed');
    setConfirmed(newStatus === 'Confirmed' || isAdvanced);

    let userName = 'Saksham Garg';
    let userRole = 'Merchandiser';
    try {
      const currentUserStr = typeof localStorage !== 'undefined' ? localStorage.getItem('erp_user') : null;
      if (currentUserStr) {
        const u = JSON.parse(currentUserStr);
        if (u.name) userName = u.name;
        if (u.role) userRole = u.role.split(' ')[0] || 'Merchandiser';
      }
    } catch (e) { }

    const nowIso = new Date().toISOString();
    const historyText = isDraft
      ? `Order saved as draft (${userName} (${userRole}))`
      : `Order saved & confirmed (${userName} (${userRole}))`;

    const newHistoryEntry = {
      date: nowIso,
      dateFormatted: formatDateWithTime(nowIso),
      text: historyText
    };

    const updatedHistory = [newHistoryEntry, ...orderHistory];
    setOrderHistory(updatedHistory);

    const updatedArticles = Array.isArray(order.articles) ? order.articles.map(art => {
      const artName = art.name;
      const setupMatch = articleSetupList.find(s => s.id === art.id || (s.name || '').toLowerCase() === (artName || '').toLowerCase());
      const sourceFabrics = setupMatch
        ? setupMatch.roles.map(r => ({
          id: r.id,
          role: r.role || '',
          pieceLabel: r.role || '',
          fabricQuality: r.quality || '',
          fabricName: r.quality || '',
          orderColors: Array.isArray(r.orderColors) ? r.orderColors : undefined,
          colourConfigs: (r.colourConfigs && typeof r.colourConfigs === 'object') ? r.colourConfigs : (art.fabrics?.find(af => af.id === r.id)?.colourConfigs || undefined),
          color: r.colour || 'Self',
          colorName: r.colour || 'Self',
          process: r.process || ''
        }))
        : (art.fabrics || []);
      const updatedFabrics = sourceFabrics.map(f => {
        const matchRow = consumptionRows.find(r =>
          (r.articleName || '').toLowerCase() === (artName || '').toLowerCase() &&
          (!f.fabricQuality || (r.fabricQuality || '').toLowerCase() === (f.fabricQuality || '').toLowerCase())
        );
        if (matchRow && matchRow.width) {
          return { ...f, width: matchRow.width };
        }
        return f;
      });
      return {
        ...art,
        avgLength: setupMatch ? setupMatch.avgLengthIn : art.avgLength,
        avgGarmentLength: setupMatch ? setupMatch.avgLengthIn : art.avgGarmentLength,
        fabricQuality: updatedFabrics[0]?.fabricQuality || art.fabricQuality || '',
        fabrics: updatedFabrics
      };
    }) : order.articles;

    const updatedOrder = {
      ...order,
      status: newStatus,
      stage: newStage,
      hasProceededToNextStep: true,
      draftStep: isDraft ? 'detail' : null,
      accessories: addedAccessories,
      fabricConsumptions: consumptionRows,
      articles: updatedArticles,
      widthDyedRates,
      customMarketRates,
      groupSelectedWidths,
      groupPoWidths,
      articleSourcing,
      history: updatedHistory
    };

    const loggedUser = (() => {
      try {
        const s = localStorage.getItem('erp_user');
        return s ? JSON.parse(s) : null;
      } catch (e) { return null; }
    })();

    if (!isDraft && loggedUser && !isUserAdmin(loggedUser) && (confirmed || order?.isSummarySaved)) {
      const changes = [];
      if ((order.totalFabricDyed || 0) !== (updatedOrder.totalFabricDyed || 0)) {
        changes.push(`Total Dyed: ${order.totalFabricDyed || 0}m → ${updatedOrder.totalFabricDyed || 0}m`);
      }
      if ((order.totalFabricGreige || 0) !== (updatedOrder.totalFabricGreige || 0)) {
        changes.push(`Total Greige: ${order.totalFabricGreige || 0}m → ${updatedOrder.totalFabricGreige || 0}m`);
      }
      if (changes.length === 0) {
        changes.push('Updated Fabric Consumption / Order Details');
      }
      addApprovalSubmission({
        moduleName: 'Sales Orders',
        recordId: order.id,
        title: `Order Edit Approval: ${order.styleName || order.id} (#${order.id})`,
        details: changes.join(' • '),
        changes,
        proposedOrder: updatedOrder,
        submittedByName: loggedUser.name || 'Staff',
        submittedByEmail: loggedUser.email || ''
      });
      setHasDetailUnsavedChanges(false);
      clearAllDirty();
      setToastMessage('Order changes sent to Admin for approval! Changes will save once Admin approves.');
      setShowToast(true);
      setTimeout(() => setShowToast(false), 3500);
      return;
    }

    const saved = getStoredData('erp_sales_orders_v1', []);
    const updated = [updatedOrder, ...saved.filter(o => o.id !== updatedOrder.id)];
    setStoredData('erp_sales_orders_v1', updated);
    syncLinkedProcessPOsWithOrder(updatedOrder);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new Event('erp_orders_updated'));
      window.dispatchEvent(new CustomEvent('erp_sales_order_updated', { detail: updatedOrder }));
    }

    if (onUpdateOrder) {
      onUpdateOrder(updatedOrder);
    }

    if (isDraft) {
      setToastMessage('Order saved as Draft successfully!');
      setShowToast(true);
      setTimeout(() => {
        setShowToast(false);
        if (!skipRedirect && onBack) onBack();
      }, 600);
    } else {
      setToastMessage(`Order #${updatedOrder.id || ''} saved & confirmed successfully!`);
      setShowToast(true);
      setTimeout(() => {
        setShowToast(false);
        if (!skipRedirect && onBack) onBack();
      }, 600);
    }
    return true;
  };
  detailSaveHandlerRef.current = () => handleSaveFullOrder(order?.status === 'Draft' ? 'Draft' : 'Saved', true);

  const handleSaveAllBOM = () => {
    const currentScroll = typeof window !== 'undefined' ? window.scrollY : 0;
    const updatedOrder = {
      ...order,
      accessories: addedAccessories
    };
    const saved = getStoredData('erp_sales_orders_v1', []);
    const updated = [updatedOrder, ...saved.filter(o => o.id !== updatedOrder.id)];
    setStoredData('erp_sales_orders_v1', updated);
    syncLinkedProcessPOsWithOrder(updatedOrder);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new Event('erp_orders_updated'));
      window.dispatchEvent(new CustomEvent('erp_sales_order_updated', { detail: updatedOrder }));
    }

    if (onUpdateOrder) {
      onUpdateOrder(updatedOrder);
    }

    setToastMessage(`Accessories BOM for ${bomCustomerName} saved successfully!`);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);

    if (typeof window !== 'undefined') {
      requestAnimationFrame(() => {
        window.scrollTo({ top: currentScroll, behavior: 'instant' });
      });
    }
  };


  const renderCategoryCardTable = (cat, item, selectedArticles, isEditing = true) => {
    const inputStyle = {
      border: isEditing ? '1.5px solid #cbd5e1' : '1px solid #e2e8f0',
      borderRadius: '6px',
      height: '34px',
      minHeight: '34px',
      padding: '4px 8px',
      fontSize: '12px',
      lineHeight: '1.4',
      backgroundColor: isEditing ? '#ffffff' : '#f8fafc',
      color: '#0f172a',
      cursor: isEditing ? 'text' : 'default',
      boxShadow: 'none',
      width: '100%',
      opacity: 1
    };
    const selectStyle = {
      border: isEditing ? '1.5px solid #cbd5e1' : '1px solid #e2e8f0',
      borderRadius: '6px',
      height: '34px',
      minHeight: '34px',
      padding: '4px 26px 4px 8px',
      fontSize: '12px',
      lineHeight: '1.4',
      backgroundColor: isEditing ? '#ffffff' : '#f8fafc',
      color: '#0f172a',
      cursor: isEditing ? 'pointer' : 'default',
      boxShadow: 'none',
      width: '100%',
      opacity: 1
    };

    const rawArticlesToRender = Array.isArray(selectedArticles)
      ? (selectedArticles.length > 0 ? selectedArticles : [orderArticles[0]?.name || 'Kurta'])
      : [selectedArticles || orderArticles[0]?.name || 'Kurta'];
    const seenArticles = new Set();
    const articlesToRender = [];
    for (const art of rawArticlesToRender) {
      const lower = (art || '').trim().toLowerCase();
      if (lower && !seenArticles.has(lower)) {
        seenArticles.add(lower);
        articlesToRender.push(art);
      }
    }

    const matchedMasterAccForUnit = (masterAccessories || []).find(m => {
      const mName = (m.name || '').toLowerCase().trim();
      const targetName = (item.varietyName || item.name || '').toLowerCase().trim();
      return mName && targetName && (mName === targetName || targetName.startsWith(mName) || targetName.includes(mName));
    });
    const unitLabel = matchedMasterAccForUnit?.unit || item.unit || (['Lace', 'Thread', 'Dori', 'Elastic'].some(k => matchesCategory(k, item.category)) ? 'MTR' : 'PCS');
    const isButtonCategory = matchesCategory('Buttons', item.category) || matchesCategory('Button', item.category);
    const isTasselCategory = matchesCategory('Tassels', item.category) || matchesCategory('Tassel', item.category);
    const isThreadCategory = matchesCategory('Thread', item.category) || matchesCategory('Threads', item.category);
    const isDoriCategory = matchesCategory('Dori', item.category);
    const doriEntries = isDoriCategory
      ? (Array.isArray(matchedMasterAccForUnit?.doriFabricEntries) && matchedMasterAccForUnit.doriFabricEntries.length > 0
        ? matchedMasterAccForUnit.doriFabricEntries
        : (Array.isArray(matchedMasterAccForUnit?.fabricEntries) ? matchedMasterAccForUnit.fabricEntries : []))
      : [];
    const doriFabricOptions = Array.from(new Set(
      doriEntries.map(fe => String(fe?.fabricQuality || '').trim()).filter(Boolean)
    ));
    const isStitchingThread = isThreadCategory && String(matchedMasterAccForUnit?.threadPattern || item?.threadPattern || '').trim().toLowerCase() === 'stitching';
    const showThreadMasterCols = isTasselCategory || isThreadCategory;
    const masterMaxShrink = getAccessoryMasterMaxShrinkage(item);
    const hasShrinkageBase = masterMaxShrink !== null;
    const getAccArticleSourcing = (artName) => {
      if (item?.articleSourcing && item.articleSourcing[artName]) {
        return item.articleSourcing[artName];
      }
      return 'Greige';
    };
    const allArticlesDyed = articlesToRender.length > 0 && articlesToRender.every(a => {
      const rws = getCardArticleRows(item, a);
      return rws.length > 0
        ? rws.every(r => (r.sourcing || getAccArticleSourcing(a)) === 'Dyed')
        : getAccArticleSourcing(a) === 'Dyed';
    });
    const hasShrinkage = hasShrinkageBase && !allArticlesDyed;

    const masterThreads = showThreadMasterCols ? (masterAccessories || []).filter(m => matchesCategory('Thread', m.category)) : [];
    const storedThreadColors = showThreadMasterCols ? (getStoredThreadBrandColors() || []).filter(t => t && t.active !== false) : [];
    const storedThreadSizes = showThreadMasterCols ? (getStoredThreadSizes() || []).filter(t => t && t.active !== false) : [];
    const threadMasterBrands = showThreadMasterCols
      ? getStoredData('raindrop_thread_brands_v1', [
        {
          id: 'TB-001',
          brandName: 'Sapphire',
          rates: [
            { boxSizeId: 'TBS-001', totalMts: 6000, rate: '' },
            { boxSizeId: 'TBS-004', totalMts: 8000, rate: '' },
            { boxSizeId: 'TBS-002', totalMts: 5000, rate: '' }
          ]
        }
      ])
      : [];
    const threadMasterQualities = showThreadMasterCols
      ? getStoredData('raindrop_thread_qualities_v1', [
        { id: 'TQ-001', name: '2 Ply Poly' },
        { id: 'TQ-002', name: '3 Ply Poly' },
        { id: 'TQ-003', name: '2 Ply Pure Cotton' },
        { id: 'TQ-004', name: '3 Ply Pure Cotton' },
        { id: 'TQ-005', name: 'Embroidery Viscose' },
        { id: 'TQ-006', name: 'Embroidery Poly' }
      ])
      : [];
    const threadMasterBoxSizes = showThreadMasterCols
      ? getStoredData('raindrop_thread_box_sizes_v1', [
        { id: 'TBS-001', sizeName: '1' },
        { id: 'TBS-002', sizeName: '2' },
        { id: 'TBS-003', sizeName: '3' },
        { id: 'TBS-004', sizeName: '4' }
      ])
      : [];

    const threadBrandOptions = showThreadMasterCols
      ? Array.from(new Set([
        ...threadMasterBrands.map(b => b.brandName || b.name),
        ...storedThreadColors.map(t => t.brandName),
        ...storedThreadSizes.map(t => t.brandName),
        ...masterThreads.map(m => m.brandName || m.brand || m.name)
      ].map(s => String(s || '').trim()).filter(Boolean)))
      : [];

    const getThreadQualityOptions = (brandName) => {
      if (!showThreadMasterCols) return [];
      const bClean = String(brandName || '').trim().toLowerCase();
      const matchedBrand = bClean
        ? threadMasterBrands.find(b => String(b.brandName || b.name || '').trim().toLowerCase() === bClean)
        : null;
      const brandQualities = matchedBrand && Array.isArray(matchedBrand.rates)
        ? matchedBrand.rates
          .map(r => r.qualityName || threadMasterQualities.find(q => q.id === r.qualityId)?.name)
          .filter(Boolean)
        : [];
      return Array.from(new Set([
        ...(brandQualities.length > 0 ? brandQualities : []),
        ...threadMasterQualities.map(q => q.name),
        ...masterThreads.map(m => m.quality || m.threadSize || m.name),
        ...storedThreadSizes.map(t => t.packagingType)
      ].map(s => String(s || '').trim()).filter(Boolean)));
    };

    const getThreadNoOptions = (brandName) => {
      if (!isTasselCategory) return [];
      const bClean = String(brandName || '').trim().toLowerCase();
      const matchedBrand = bClean
        ? threadMasterBrands.find(b => String(b.brandName || b.name || '').trim().toLowerCase() === bClean)
        : null;
      const brandBoxSizes = matchedBrand && Array.isArray(matchedBrand.rates)
        ? matchedBrand.rates
          .map(r => threadMasterBoxSizes.find(bs => bs.id === r.boxSizeId)?.sizeName)
          .filter(Boolean)
        : [];
      const matchingColors = bClean
        ? storedThreadColors.filter(t => String(t.brandName || '').trim().toLowerCase() === bClean)
        : storedThreadColors;
      const sourceColors = matchingColors.length > 0 ? matchingColors : storedThreadColors;
      return Array.from(new Set([
        ...sourceColors.map(t => t.colorNumber),
        ...(brandBoxSizes.length > 0 ? brandBoxSizes : threadMasterBoxSizes.map(bs => bs.sizeName)),
        ...masterThreads.map(m => m.threadNumber || m.colorNumber || m.threadNo)
      ].map(s => String(s || '').trim()).filter(Boolean)));
    };

    return (
      <div className="table-responsive" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
        <style>{`
          .acc-card-table tbody tr.acc-article-divider > td {
            border-bottom: 2.5px solid #334155 !important;
          }
          .acc-card-table tbody tr:not(.acc-article-divider) > td {
            border-bottom: 1px solid #f1f5f9 !important;
          }
        `}</style>
        <table className="table table-borderless align-middle mb-0 acc-card-table" style={{ fontSize: '11.5px', borderCollapse: 'collapse' }}>
          <thead>
            <tr className="text-muted text-uppercase" style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.03em', borderBottom: '1.5px solid #e2e8f0', whiteSpace: 'nowrap' }}>
              <th style={{ padding: '6px 5px' }}>Article</th>
              <th style={{ padding: '6px 5px' }}>Art. Colour</th>
              <th style={{ padding: '6px 5px', textAlign: 'center' }}>Pcs</th>
              {!isThreadCategory && (
                <th style={{ padding: '6px 5px', textAlign: 'center', lineHeight: 1.15 }}>
                  {hasShrinkageBase ? 'Dyed' : 'Req/Pc'}<br /><span style={{ fontSize: '9px', fontWeight: 600 }}>({unitLabel}{hasShrinkageBase ? '/Pc' : ''})</span>
                </th>
              )}
              {hasShrinkage && (
                <>
                  <th style={{ padding: '6px 5px', textAlign: 'center' }}>Shrink %</th>
                  <th style={{ padding: '6px 5px', textAlign: 'center', lineHeight: 1.15 }}>
                    Greige<br /><span style={{ fontSize: '9px', fontWeight: 600 }}>({unitLabel}/Pc)</span>
                  </th>
                </>
              )}
              {isThreadCategory && (
                <th style={{ padding: '6px 5px', textAlign: 'center' }}>No. of Line</th>
              )}
              {isButtonCategory && (
                <th style={{ padding: '6px 5px', textAlign: 'center' }}>Extra/Pack</th>
              )}
              {showThreadMasterCols && (
                <>
                  <th style={{ padding: '6px 5px' }}>Brand Name</th>
                  <th style={{ padding: '6px 5px' }}>Quality</th>
                  <th style={{ padding: '6px 5px' }}>Thread No.</th>
                </>
              )}
              <th style={{ padding: '6px 5px' }}>Placement</th>
              {isThreadCategory && !isStitchingThread && (
                <th style={{ padding: '6px 5px', textAlign: 'center', lineHeight: 1.15 }}>
                  Thread Required<br /><span style={{ fontSize: '9px', fontWeight: 600 }}>(Metres)</span>
                </th>
              )}
              <th style={{ padding: '6px 5px' }}>Acc. Colour</th>
              {!isThreadCategory && (
                <th style={{ padding: '6px 5px' }}>Size</th>
              )}
              {isDoriCategory && (
                <>
                  <th style={{ padding: '6px 5px' }}>Fabric Quality</th>
                  <th style={{ padding: '6px 5px' }}>Width Size</th>
                </>
              )}
              <th style={{ padding: '6px 5px' }}>Source</th>
              {hasShrinkageBase ? (
                <>
                  <th style={{ padding: '6px 5px', textAlign: 'center' }}>Total Dyed</th>
                  {hasShrinkage && (
                    <th style={{ padding: '6px 5px', textAlign: 'center' }}>Total Greige</th>
                  )}
                </>
              ) : (
                <th style={{ padding: '6px 5px', textAlign: 'center' }}>Total Req</th>
              )}
            </tr>
          </thead>
          <tbody>
            {articlesToRender.map((currentArticle, artIdx) => {
              const rows = getCardArticleRows(item, currentArticle);
              const colorOptions = getArticleColorOptions(currentArticle);
              const isBottom = /pant|plazo|palazzo|pajama|salwar|bottom|trouser/i.test(currentArticle || '');
              const artObj = (orderArticles || []).find(a => (a.name || '').toLowerCase() === (currentArticle || '').toLowerCase()) ||
                (order?.articles || []).find(a => (a.name || '').toLowerCase() === (currentArticle || '').toLowerCase());
              const totalArtQty = (artObj?.totalPieces !== undefined && artObj?.totalPieces !== null) ? Number(artObj.totalPieces) : (Number(order?.totalGarments) || 0);
              const totalAllQty = colorOptions.reduce((sum, co) => sum + (parseFloat(co.qty) || 0), 0) || totalArtQty;
              const articleMaxShrink = getAccessoryMasterMaxShrinkage(item);

              const rawBlocksForPl = Array.isArray(matchedMasterAccForUnit?.articlePlacements)
                ? matchedMasterAccForUnit.articlePlacements
                : [];
              const artBlocksForPl = rawBlocksForPl.filter(ab =>
                (ab?.article || '').toLowerCase().trim() === (currentArticle || '').toLowerCase().trim()
              );
              const blocksToUseForPl = artBlocksForPl.length > 0 ? artBlocksForPl : rawBlocksForPl;
              const masterPlacements = [];
              const seenPl = new Set();
              blocksToUseForPl.forEach(ab => {
                (ab?.placements || []).forEach(pl => {
                  const pName = (pl?.placement || '').trim();
                  if (pName && !seenPl.has(pName.toLowerCase())) {
                    seenPl.add(pName.toLowerCase());
                    masterPlacements.push({
                      placement: pName,
                      threadRequired: pl?.threadRequired
                    });
                  }
                });
              });

              return rows.map((row, rIdx) => {
                const isArticleDyed = (row.sourcing || getAccArticleSourcing(currentArticle)) === 'Dyed';
                const isAllColours = row.articleColor === 'All colours';
                const currentPl = row.placement ?? (masterPlacements.length === 1 ? masterPlacements[0].placement : '');
                const matchedPl = masterPlacements.find(mp => mp.placement.toLowerCase() === String(currentPl || '').toLowerCase());
                const defaultThreadReq = (matchedPl?.threadRequired !== undefined && matchedPl?.threadRequired !== '')
                  ? matchedPl.threadRequired
                  : '';
                const hasExplicitReq = row.reqPerPc !== undefined && row.reqPerPc !== null && String(row.reqPerPc).trim() !== '';
                const effectiveReqPerPcStr = hasExplicitReq
                  ? String(row.reqPerPc)
                  : (defaultThreadReq !== '' ? String(defaultThreadReq) : '');
                const reqVal = parseFloat(effectiveReqPerPcStr) || 0;
                const packInput = row.extraPerPack !== undefined && row.extraPerPack !== null ? String(row.extraPerPack).trim() : '';
                const packNum = parseFloat(packInput);
                const packVal = (!isNaN(packNum) && packNum >= 0) ? packNum : 0;
                const hasExplicitShrink = row.shrinkagePct !== undefined && row.shrinkagePct !== null && String(row.shrinkagePct).trim() !== '';
                const effectiveShrinkStr = hasExplicitShrink
                  ? String(row.shrinkagePct)
                  : (articleMaxShrink !== null ? String(articleMaxShrink) : '');
                const shrinkVal = (hasShrinkage && !isArticleDyed) ? (parseFloat(effectiveShrinkStr) || 0) : 0;
                const artPcs = parseFloat(row.totalQty) || (isAllColours ? totalAllQty : 0);
                const threadLineCount = isThreadCategory
                  ? (row.noOfLines !== undefined && row.noOfLines !== null && String(row.noOfLines).trim() !== ''
                    ? (parseFloat(row.noOfLines) || 0)
                    : 1)
                  : 1;
                const reqQty = artPcs * reqVal * threadLineCount;
                const packQty = artPcs * packVal;
                const baseCalc = reqQty + packQty;
                const shrinkQty = (baseCalc * shrinkVal) / 100;
                const liveTotalNum = baseCalc + shrinkQty;
                const liveTotal = liveTotalNum % 1 === 0 ? liveTotalNum.toFixed(0) : liveTotalNum.toFixed(1);
                const liveDyedTotal = baseCalc % 1 === 0 ? baseCalc.toFixed(0) : baseCalc.toFixed(1);
                const greigePerPcVal = (reqVal > 0 && !isArticleDyed) ? (reqVal * (1 + shrinkVal / 100)) : 0;
                const isJobWork = /job/i.test(row.source || '');
                const isArticleEndDivider = rIdx === rows.length - 1;

                return (
                  <tr
                    key={`${currentArticle}_${row.id || rIdx}`}
                    className={isArticleEndDivider ? 'acc-article-divider' : ''}
                  >
                    {/* 1. Article */}
                    <td style={{ minWidth: '94px', verticalAlign: 'middle', padding: '4px 5px' }}>
                      <div className="d-flex align-items-center gap-1 fw-semibold text-dark" style={{ fontSize: '11.5px', whiteSpace: 'nowrap' }}>
                        <span>{isBottom ? '👖' : '👘'}</span>
                        <span>{currentArticle}</span>
                        {isAllColours && (
                          <span
                            className="badge ms-1.5"
                            style={{
                              backgroundColor: '#fef3c7',
                              color: '#b45309',
                              fontSize: '9.5px',
                              fontWeight: 800,
                              padding: '2px 5px',
                              lineHeight: 1.1,
                              borderRadius: '4px',
                              border: '1px solid #fde68a'
                            }}
                          >
                            FILLS ALL
                          </span>
                        )}
                      </div>
                      {hasShrinkageBase && (
                        <div className="mt-1">
                          {isEditing ? (
                            <div
                              className="d-inline-flex border"
                              style={{
                                borderColor: '#cbd5e1',
                                borderRadius: '3px',
                                overflow: 'hidden',
                                backgroundColor: '#f8fafc'
                              }}
                            >
                              <button
                                type="button"
                                style={{
                                  fontSize: '10px',
                                  fontWeight: !isArticleDyed ? 700 : 500,
                                  padding: '1px 6px',
                                  border: 'none',
                                  backgroundColor: !isArticleDyed ? '#2563eb' : '#ffffff',
                                  color: !isArticleDyed ? '#ffffff' : '#64748b',
                                  cursor: 'pointer'
                                }}
                                onClick={() => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'sourcing', 'Greige')}
                              >
                                Greige
                              </button>
                              <button
                                type="button"
                                style={{
                                  fontSize: '10px',
                                  fontWeight: isArticleDyed ? 700 : 500,
                                  padding: '1px 6px',
                                  border: 'none',
                                  borderLeft: '1px solid #cbd5e1',
                                  backgroundColor: isArticleDyed ? '#2563eb' : '#ffffff',
                                  color: isArticleDyed ? '#ffffff' : '#64748b',
                                  cursor: 'pointer'
                                }}
                                onClick={() => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'sourcing', 'Dyed')}
                              >
                                Dyed
                              </button>
                            </div>
                          ) : (
                            <span
                              className="badge"
                              style={{
                                fontSize: '9.5px',
                                padding: '2px 6px',
                                backgroundColor: '#eff6ff',
                                color: '#2563eb',
                                border: '1px solid #bfdbfe',
                                borderRadius: '4px'
                              }}
                            >
                              {isArticleDyed ? 'Dyed' : 'Greige'}
                            </span>
                          )}
                        </div>
                      )}
                      {isTasselCategory && (
                        <div className="mt-1">
                          {isEditing ? (
                            <div
                              className="d-inline-flex border"
                              style={{
                                borderColor: '#cbd5e1',
                                borderRadius: '3px',
                                overflow: 'hidden',
                                backgroundColor: '#f8fafc',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              <button
                                type="button"
                                style={{
                                  fontSize: '9.5px',
                                  fontWeight: row.source === 'Ready Made' ? 700 : 500,
                                  padding: '1px 5px',
                                  border: 'none',
                                  backgroundColor: row.source === 'Ready Made' ? '#2563eb' : '#ffffff',
                                  color: row.source === 'Ready Made' ? '#ffffff' : '#64748b',
                                  cursor: 'pointer'
                                }}
                                onClick={() => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'source', 'Ready Made')}
                              >
                                Ready Made
                              </button>
                              <button
                                type="button"
                                style={{
                                  fontSize: '9.5px',
                                  fontWeight: isJobWork ? 700 : 500,
                                  padding: '1px 5px',
                                  border: 'none',
                                  borderLeft: '1px solid #cbd5e1',
                                  backgroundColor: isJobWork ? '#2563eb' : '#ffffff',
                                  color: isJobWork ? '#ffffff' : '#64748b',
                                  cursor: 'pointer'
                                }}
                                onClick={() => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'source', 'Job Work')}
                              >
                                Job Work
                              </button>
                            </div>
                          ) : row.source ? (
                            <span
                              className="badge"
                              style={{
                                fontSize: '9.5px',
                                padding: '2px 6px',
                                backgroundColor: '#eff6ff',
                                color: '#2563eb',
                                border: '1px solid #bfdbfe',
                                borderRadius: '4px'
                              }}
                            >
                              {row.source}
                            </span>
                          ) : null}
                        </div>
                      )}
                    </td>

                    {/* 2. Article Colour */}
                    <td style={{ minWidth: '128px', padding: '4px 5px' }}>
                      {isEditing ? (
                        <select
                          className="form-select form-select-sm"
                          value={row.articleColor || ''}
                          onChange={(e) => handleUpdateCardRowArticleColor(item.id, currentArticle, rIdx, e.target.value)}
                          style={selectStyle}
                        >
                          <option value="All colours">All colours</option>
                          {colorOptions.map((co, cIdx) => (
                            <option key={cIdx} value={co.display}>{co.display}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-dark fw-medium" style={{ fontSize: '13px' }}>
                          {row.articleColor || '—'}
                        </span>
                      )}
                    </td>

                    {/* 3. Garment Pcs */}
                    <td style={{ textAlign: 'center', minWidth: '64px', padding: '4px 5px' }}>
                      <span className="badge fw-semibold" style={{ backgroundColor: '#e0f2fe', color: '#0284c7', fontSize: '11px', padding: '4px 7px', borderRadius: '5px' }}>
                        {isAllColours ? (row.totalQty && row.totalQty !== '—' ? row.totalQty : totalAllQty) : (row.totalQty || 0)} pcs
                      </span>
                    </td>

                    {/* 4. Req / Pc (Hidden for Thread) */}
                    {!isThreadCategory && (
                      <td style={{ minWidth: '58px', padding: '4px 5px' }}>
                        {isEditing ? (
                          <input
                            type="number"
                            min="0"
                            step={['Lace', 'Thread', 'Dori', 'Elastic'].some(k => matchesCategory(k, item.category)) ? '0.1' : '1'}
                            className="form-control form-control-sm text-center fw-bold"
                            value={effectiveReqPerPcStr}
                            placeholder="0"
                            onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'reqPerPc', e.target.value)}
                            style={{ ...inputStyle, maxWidth: '60px', margin: '0 auto', borderColor: '#818cf8', backgroundColor: '#ffffff' }}
                          />
                        ) : (
                          <span className="d-block text-center text-dark fw-bold" style={{ fontSize: '13px' }}>
                            {effectiveReqPerPcStr || '0'}
                          </span>
                        )}
                      </td>
                    )}

                    {/* 4-shrink & 4-greige. Shrinkage % & Greige (Unit/Pc) right after Dyed */}
                    {hasShrinkage && (() => {
                      const maxShrink = articleMaxShrink;
                      return (
                        <>
                          <td style={{ minWidth: '72px', padding: '4px 5px', verticalAlign: 'middle' }}>
                            {isArticleDyed ? (
                              <span className="d-block text-center text-muted" style={{ fontSize: '12px' }}>—</span>
                            ) : isEditing ? (
                              <div>
                                <input
                                  type="number"
                                  min="0"
                                  max={maxShrink !== null ? maxShrink : 50}
                                  step="0.5"
                                  className="form-control form-control-sm text-center"
                                  value={effectiveShrinkStr}
                                  placeholder="0"
                                  onKeyDown={(e) => {
                                    if (['-', '+', 'e', 'E'].includes(e.key)) {
                                      e.preventDefault();
                                    }
                                  }}
                                  onChange={(e) => {
                                    let val = e.target.value;
                                    if (val !== '') {
                                      const num = parseFloat(val);
                                      if (!isNaN(num)) {
                                        if (num < 0) val = '0';
                                        else if (maxShrink !== null && num > maxShrink) val = String(maxShrink);
                                      }
                                    }
                                    handleUpdateCardRowField(item.id, currentArticle, rIdx, 'shrinkagePct', val);
                                  }}
                                  style={inputStyle}
                                  title={maxShrink !== null ? `Shrinkage % (Max: ${maxShrink}%)` : 'Shrinkage %'}
                                />
                                {maxShrink !== null && (
                                  <div className="text-muted text-center mt-1" style={{ fontSize: '10px', lineHeight: 1.1, whiteSpace: 'nowrap' }}>
                                    Max: {maxShrink}%
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="d-block text-center text-dark" style={{ fontSize: '12px' }}>
                                {shrinkVal > 0 ? `${shrinkVal}%` : '0%'}
                              </span>
                            )}
                          </td>
                          <td style={{ minWidth: '72px', padding: '4px 5px', textAlign: 'center', verticalAlign: 'middle' }}>
                            {isArticleDyed ? (
                              <span className="text-muted font-monospace" style={{ fontSize: '12px' }}>—</span>
                            ) : (
                              <div
                                className="d-inline-flex align-items-center justify-content-center font-monospace"
                                style={{
                                  minWidth: '54px',
                                  height: '26px',
                                  padding: '0 6px',
                                  borderRadius: '4px',
                                  backgroundColor: '#ffffff',
                                  color: '#0f172a',
                                  border: '1.5px solid #2563eb',
                                  fontSize: '12px',
                                  fontWeight: 700
                                }}
                              >
                                {greigePerPcVal > 0 ? greigePerPcVal.toFixed(2) : '0.00'}
                              </div>
                            )}
                          </td>
                        </>
                      );
                    })()}

                    {/* 4a-thread. No. of Line (Thread only) */}
                    {isThreadCategory && (
                      <td style={{ minWidth: '72px', padding: '4px 5px' }}>
                        {isEditing ? (
                          <input
                            type="number"
                            min="0"
                            step="1"
                            className="form-control form-control-sm text-center fw-bold"
                            value={row.noOfLines ?? ''}
                            placeholder="1"
                            onKeyDown={(e) => {
                              if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                            }}
                            onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'noOfLines', e.target.value)}
                            style={{ ...inputStyle, maxWidth: '60px', margin: '0 auto', borderColor: '#818cf8', backgroundColor: '#ffffff' }}
                          />
                        ) : (
                          <span className="d-block text-center text-dark fw-bold" style={{ fontSize: '13px' }}>
                            {row.noOfLines || '1'}
                          </span>
                        )}
                      </td>
                    )}

                    {/* 4b. Extra Piece Per Pack (Buttons) */}
                    {isButtonCategory && (
                      <td style={{ width: '62px', minWidth: '58px', maxWidth: '66px', padding: '4px 4px' }}>
                        {isEditing ? (
                          <input
                            type="number"
                            min="0"
                            step="1"
                            className="form-control form-control-sm text-center"
                            value={row.extraPerPack ?? ''}
                            placeholder="0"
                            onKeyDown={(e) => {
                              if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                            }}
                            onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'extraPerPack', e.target.value)}
                            style={inputStyle}
                            title="Extra Piece Per Pack"
                          />
                        ) : (
                          <span className="d-block text-center text-dark" style={{ fontSize: '13px' }}>
                            {row.extraPerPack || '0'}
                          </span>
                        )}
                      </td>
                    )}

                    {/* 4c. Tassels & Thread Columns: Brand Name, Quality, Thread Number (from Thread Master) */}
                    {showThreadMasterCols && (
                      <>
                        <td style={{ minWidth: '120px', padding: '4px 5px' }}>
                          {isEditing ? (
                            threadBrandOptions.length > 0 ? (
                              <select
                                className="form-select form-select-sm"
                                value={row.brandName ?? ''}
                                onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'brandName', e.target.value)}
                                style={selectStyle}
                              >
                                <option value="">Select Brand</option>
                                {threadBrandOptions.map((bOpt, bIdx) => (
                                  <option key={bIdx} value={bOpt}>{bOpt}</option>
                                ))}
                                {row.brandName && !threadBrandOptions.includes(row.brandName) && (
                                  <option value={row.brandName}>{row.brandName}</option>
                                )}
                              </select>
                            ) : (
                              <SpellCheckInput
                                value={row.brandName ?? ''}
                                placeholder="Brand Name"
                                onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'brandName', e.target.value)}
                                style={inputStyle}
                              />
                            )
                          ) : (
                            <span className="text-dark" style={{ fontSize: '12px' }}>{row.brandName || '—'}</span>
                          )}
                        </td>
                        <td style={{ minWidth: '110px', padding: '4px 5px' }}>
                          {isEditing ? (
                            (() => {
                              const tQualOpts = getThreadQualityOptions(row.brandName);
                              return tQualOpts.length > 0 ? (
                                <select
                                  className="form-select form-select-sm"
                                  value={row.quality ?? ''}
                                  onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'quality', e.target.value)}
                                  style={selectStyle}
                                >
                                  <option value="">Select Quality</option>
                                  {tQualOpts.map((qOpt, qIdx) => (
                                    <option key={qIdx} value={qOpt}>{qOpt}</option>
                                  ))}
                                  {row.quality && !tQualOpts.includes(row.quality) && (
                                    <option value={row.quality}>{row.quality}</option>
                                  )}
                                </select>
                              ) : (
                                <SpellCheckInput
                                  value={row.quality ?? ''}
                                  placeholder="Quality"
                                  onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'quality', e.target.value)}
                                  style={inputStyle}
                                />
                              );
                            })()
                          ) : (
                            <span className="text-dark" style={{ fontSize: '12px' }}>{row.quality || '—'}</span>
                          )}
                        </td>
                        <td style={{ minWidth: '105px', padding: '4px 5px' }}>
                          {isEditing ? (
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              placeholder="Thread No."
                              value={row.threadNumber ?? ''}
                              onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'threadNumber', e.target.value)}
                              style={inputStyle}
                            />
                          ) : (
                            <span className="text-dark" style={{ fontSize: '12px' }}>{row.threadNumber || '—'}</span>
                          )}
                        </td>
                      </>
                    )}

                    {/* 6. Placement */}
                    <td style={{ minWidth: '118px', padding: '4px 5px' }}>
                      {isEditing ? (
                        masterPlacements.length > 0 ? (
                          <select
                            className="form-select form-select-sm"
                            style={selectStyle}
                            value={currentPl}
                            onChange={(e) => {
                              const val = e.target.value;
                              handleUpdateCardRowField(item.id, currentArticle, rIdx, 'placement', val);
                              const selPl = masterPlacements.find(mp => mp.placement === val);
                              if (selPl && selPl.threadRequired !== undefined && selPl.threadRequired !== '') {
                                handleUpdateCardRowField(item.id, currentArticle, rIdx, 'reqPerPc', String(selPl.threadRequired));
                              }
                            }}
                          >
                            <option value="">Select Placement...</option>
                            {currentPl && !masterPlacements.some(mp => mp.placement === currentPl) && (
                              <option value={currentPl}>{currentPl}</option>
                            )}
                            {masterPlacements.map(mp => (
                              <option key={mp.placement} value={mp.placement}>
                                {mp.placement}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <SpellCheckInput
                            placeholder="e.g. Front Placket"
                            value={row.placement ?? ''}
                            onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'placement', e.target.value)}
                            style={inputStyle}
                          />
                        )
                      ) : (
                        <span className="text-dark" style={{ fontSize: '13px' }}>{currentPl || '—'}</span>
                      )}
                    </td>

                    {/* 6b. Thread Required (Metres) — Thread only (read-only from Master, hidden for Stitching) */}
                    {isThreadCategory && !isStitchingThread && (() => {
                      const threadReqSuffix = 'm';
                      return (
                        <td style={{ minWidth: '100px', padding: '4px 5px', textAlign: 'center' }}>
                          <div
                            className="d-inline-flex align-items-center justify-content-center bg-light rounded-2 font-monospace fw-bold text-dark"
                            style={{ border: '1px solid #e2e8f0', height: '32px', padding: '0 10px', gap: '4px', margin: '0 auto', fontSize: '12.5px', cursor: 'default' }}
                            title="Sourced from Accessories Master (Placement)"
                          >
                            <span>{effectiveReqPerPcStr || '0'}</span>
                            <span className="text-muted" style={{ fontSize: '11.5px', fontWeight: 600 }}>{threadReqSuffix}</span>
                          </div>
                        </td>
                      );
                    })()}

                    {/* 7. Accessory Colour */}
                    <td style={{ minWidth: '132px', padding: '4px 5px' }}>
                      {isEditing ? (() => {
                        const isButtonAcc = (item.category || '').toLowerCase().includes('button');
                        const availColors = getItemAvailableColors(item);
                        const masterNames = isButtonAcc
                          ? []
                          : (masterColorsList || []).filter(c => c && c.active !== false).map(c => c.name).filter(Boolean);
                        const colorChoices = Array.from(new Set([
                          ...(availColors.length > 0 ? availColors : []),
                          ...masterNames
                        ]));
                        const isOpenHere =
                          openAccColorDropdown &&
                          openAccColorDropdown.itemId === item.id &&
                          openAccColorDropdown.article === currentArticle &&
                          openAccColorDropdown.rIdx === rIdx;
                        return (
                          <button
                            type="button"
                            className="form-select form-select-sm text-start d-flex align-items-center gap-1.5"
                            style={{
                              ...selectStyle,
                              borderColor: isOpenHere ? '#818cf8' : '#cbd5e1',
                              backgroundColor: '#ffffff'
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isOpenHere) {
                                setOpenAccColorDropdown(null);
                                return;
                              }
                              accColorTriggerRef.current = e.currentTarget;
                              const rect = e.currentTarget.getBoundingClientRect();
                              const popH = 260;
                              const showAbove = window.innerHeight - rect.bottom < popH && rect.top > popH;
                              const top = showAbove ? Math.max(8, rect.top - popH) : rect.bottom + 4;
                              const left = Math.min(Math.max(8, rect.left), window.innerWidth - 252);
                              setAccColorSearch('');
                              setOpenAccColorDropdown({
                                itemId: item.id,
                                article: currentArticle,
                                rIdx,
                                top,
                                left,
                                choices: colorChoices,
                                hideAddButton: isButtonAcc
                              });
                            }}
                          >
                            {row.accessoryColor ? (
                              <>
                                <span
                                  className="rounded-circle d-inline-block flex-shrink-0"
                                  style={{
                                    width: '9px',
                                    height: '9px',
                                    backgroundColor: getAccColorHex(row.accessoryColor),
                                    border: '1px solid #cbd5e1'
                                  }}
                                />
                                <span className="text-truncate text-dark">{row.accessoryColor}</span>
                              </>
                            ) : (
                              <span className="text-muted text-truncate">Select Colour</span>
                            )}
                          </button>
                        );
                      })() : (
                        <div className="d-flex align-items-center gap-1.5">
                          {row.accessoryColor ? (
                            <>
                              <span
                                className="rounded-circle d-inline-block flex-shrink-0"
                                style={{
                                  width: '9px',
                                  height: '9px',
                                  backgroundColor: getAccColorHex(row.accessoryColor),
                                  border: '1px solid #cbd5e1'
                                }}
                              />
                              <span className="text-dark" style={{ fontSize: '13px' }}>{row.accessoryColor}</span>
                            </>
                          ) : (
                            <span className="text-dark" style={{ fontSize: '13px' }}>—</span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* 8. Size (Hidden for Thread) */}
                    {!isThreadCategory && (
                      <td style={{ minWidth: '115px', padding: '4px 5px' }}>
                        {isEditing ? (
                          getItemAvailableSizes(item).length > 0 ? (
                            <select
                              className="form-select form-select-sm"
                              value={row.size ?? ''}
                              onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'size', e.target.value)}
                              style={{ ...selectStyle, minWidth: '105px' }}
                            >
                              <option value="">Select Size</option>
                              {getItemAvailableSizes(item).map((s, sIdx) => <option key={sIdx} value={s}>{s}</option>)}
                              {row.size && !getItemAvailableSizes(item).includes(row.size) && (
                                <option value={row.size}>{row.size}</option>
                              )}
                            </select>
                          ) : (
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              placeholder="e.g. 18L"
                              value={row.size ?? ''}
                              onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'size', e.target.value)}
                              style={inputStyle}
                            />
                          )
                        ) : (
                          <span className="text-dark" style={{ fontSize: '13px' }}>{row.size || '—'}</span>
                        )}
                      </td>
                    )}

                    {/* 8b. Dori Columns: Fabric Quality & Width Size (from Accessories Master) */}
                    {isDoriCategory && (() => {
                      const matchedDoriEntry = row.fabricQuality
                        ? doriEntries.find(fe => String(fe?.fabricQuality || '').trim().toLowerCase() === String(row.fabricQuality || '').trim().toLowerCase())
                        : null;
                      const doriWidthOptions = Array.from(new Set(
                        (matchedDoriEntry
                          ? (matchedDoriEntry.widthSizes || [])
                          : doriEntries.flatMap(fe => fe?.widthSizes || [])
                        ).map(w => String(w || '').trim()).filter(Boolean)
                      ));
                      return (
                        <>
                          <td style={{ minWidth: '125px', padding: '4px 5px' }}>
                            {isEditing ? (
                              doriFabricOptions.length > 0 ? (
                                <select
                                  className="form-select form-select-sm"
                                  value={row.fabricQuality ?? ''}
                                  onChange={(e) => {
                                    const nextFab = e.target.value;
                                    handleUpdateCardRowField(item.id, currentArticle, rIdx, 'fabricQuality', nextFab);
                                    handleUpdateCardRowField(item.id, currentArticle, rIdx, 'widthSize', '');
                                  }}
                                  style={selectStyle}
                                >
                                  <option value="">Select Fabric...</option>
                                  {doriFabricOptions.map((fq, fIdx) => (
                                    <option key={fIdx} value={fq}>{fq}</option>
                                  ))}
                                  {row.fabricQuality && !doriFabricOptions.includes(row.fabricQuality) && (
                                    <option value={row.fabricQuality}>{row.fabricQuality}</option>
                                  )}
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  placeholder="Fabric Quality"
                                  value={row.fabricQuality ?? ''}
                                  onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'fabricQuality', e.target.value)}
                                  style={inputStyle}
                                />
                              )
                            ) : (
                              <span className="text-dark" style={{ fontSize: '12px' }}>{row.fabricQuality || '—'}</span>
                            )}
                          </td>
                          <td style={{ minWidth: '100px', padding: '4px 5px' }}>
                            {isEditing ? (
                              doriWidthOptions.length > 0 ? (
                                <select
                                  className="form-select form-select-sm"
                                  value={row.widthSize ?? ''}
                                  onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'widthSize', e.target.value)}
                                  style={selectStyle}
                                >
                                  <option value="">Select Width...</option>
                                  {doriWidthOptions.map((wz, wIdx) => (
                                    <option key={wIdx} value={wz}>{wz}</option>
                                  ))}
                                  {row.widthSize && !doriWidthOptions.includes(row.widthSize) && (
                                    <option value={row.widthSize}>{row.widthSize}</option>
                                  )}
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  placeholder="Width"
                                  value={row.widthSize ?? ''}
                                  onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'widthSize', e.target.value)}
                                  style={inputStyle}
                                />
                              )
                            ) : (
                              <span className="text-dark" style={{ fontSize: '12px' }}>{row.widthSize || '—'}</span>
                            )}
                          </td>
                        </>
                      );
                    })()}

                    {/* 9. Source */}
                    <td style={{ minWidth: '142px', padding: '4px 5px' }}>
                      {isEditing ? (
                        <select
                          className="form-select form-select-sm"
                          value={row.source ?? ''}
                          onChange={(e) => handleUpdateCardRowField(item.id, currentArticle, rIdx, 'source', e.target.value)}
                          style={selectStyle}
                        >
                          <option value="">Select...</option>
                          <option value="Ready Made">Ready Made</option>
                          <option value="Job Work">Job Work</option>
                          <option value="In-House">In-House</option>
                          <option value="Vendor / Mill">Vendor / Mill</option>
                        </select>
                      ) : (
                        <span className="text-dark" style={{ fontSize: '13px' }}>{row.source || '—'}</span>
                      )}
                      {isButtonCategory && isJobWork && (
                        <div className="mt-1">
                          {isEditing ? (() => {
                            const masterNames = (masterColorsList || [])
                              .filter(c => c && c.active !== false)
                              .map(c => c.name)
                              .filter(Boolean);
                            const isOpenFabCol =
                              openAccColorDropdown &&
                              openAccColorDropdown.itemId === item.id &&
                              openAccColorDropdown.article === currentArticle &&
                              openAccColorDropdown.rIdx === rIdx &&
                              openAccColorDropdown.field === 'fabricColor';
                            const fabVal = row.fabricColor && row.fabricColor !== '—' ? row.fabricColor : '';
                            return (
                              <button
                                type="button"
                                className="form-select form-select-sm text-start d-flex align-items-center gap-1.5"
                                style={{
                                  ...selectStyle,
                                  height: '28px',
                                  fontSize: '11px',
                                  borderColor: isOpenFabCol ? '#818cf8' : '#cbd5e1',
                                  backgroundColor: '#ffffff'
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isOpenFabCol) {
                                    setOpenAccColorDropdown(null);
                                    return;
                                  }
                                  accColorTriggerRef.current = e.currentTarget;
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const popH = 260;
                                  const showAbove = window.innerHeight - rect.bottom < popH && rect.top > popH;
                                  const top = showAbove ? Math.max(8, rect.top - popH) : rect.bottom + 4;
                                  const left = Math.min(Math.max(8, rect.left), window.innerWidth - 252);
                                  setAccColorSearch('');
                                  setOpenAccColorDropdown({
                                    itemId: item.id,
                                    article: currentArticle,
                                    rIdx,
                                    field: 'fabricColor',
                                    top,
                                    left,
                                    choices: masterNames
                                  });
                                }}
                              >
                                {fabVal ? (
                                  <>
                                    <span
                                      className="rounded-circle d-inline-block flex-shrink-0"
                                      style={{
                                        width: '8px',
                                        height: '8px',
                                        backgroundColor: getAccColorHex(fabVal),
                                        border: '1px solid #cbd5e1'
                                      }}
                                    />
                                    <span className="text-truncate text-dark">{fabVal}</span>
                                  </>
                                ) : (
                                  <span className="text-muted text-truncate">Fabric Colour...</span>
                                )}
                              </button>
                            );
                          })() : (
                            <small className="text-muted d-inline-flex align-items-center gap-1" style={{ fontSize: '11px' }}>
                              Fab Col:
                              {row.fabricColor && row.fabricColor !== '—' ? (
                                <>
                                  <span
                                    className="rounded-circle d-inline-block"
                                    style={{
                                      width: '8px',
                                      height: '8px',
                                      backgroundColor: getAccColorHex(row.fabricColor),
                                      border: '1px solid #cbd5e1'
                                    }}
                                  />
                                  <span>{row.fabricColor}</span>
                                </>
                              ) : '—'}
                            </small>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Total Req / Total Dyed & Total Greige (Last Columns) */}
                    {hasShrinkageBase ? (
                      <>
                        <td style={{ textAlign: 'center', minWidth: '95px', padding: '6px 6px' }}>
                          <span className="badge fw-bold shadow-xs" style={{ backgroundColor: '#ffffff', color: '#0f172a', border: '1.5px solid #2563eb', fontSize: '12px', padding: '5px 10px', borderRadius: '5px' }}>
                            {liveDyedTotal} {unitLabel}
                          </span>
                        </td>
                        {hasShrinkage && (
                          <td style={{ textAlign: 'center', minWidth: '95px', padding: '6px 6px' }}>
                            {isArticleDyed ? (
                              <span className="text-muted font-monospace" style={{ fontSize: '12px' }}>—</span>
                            ) : (
                              <span className="badge fw-bold shadow-xs" style={{ backgroundColor: '#eef2ff', color: '#2e37a4', border: '1.5px solid #2563eb', fontSize: '12px', padding: '5px 10px', borderRadius: '5px' }}>
                                {liveTotal} {unitLabel}
                              </span>
                            )}
                          </td>
                        )}
                      </>
                    ) : (
                      <td style={{ textAlign: 'center', minWidth: '105px', padding: '6px 8px' }}>
                        <span className="badge fw-bold shadow-xs" style={{ backgroundColor: '#eef2ff', color: '#2e37a4', border: '1px solid #c7d2fe', fontSize: '12.5px', padding: '6px 12px', borderRadius: '6px' }}>
                          {liveTotal} {unitLabel}
                        </span>
                      </td>
                    )}
                  </tr>
                );
              });
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const renderCategoryItemTable = (cat, item, isEditing = true) => {
    return renderCategoryCardTable(cat, item, getCardSelectedArticles(item), isEditing);
  };

  // Edit mode vs Saved mode for Fabric Colour & Consumption table
  const [isConsumptionEditing, setIsConsumptionEditing] = useState(() => {
    if (Array.isArray(order?.fabricConsumptions) && order.fabricConsumptions.length > 0) {
      const hasAnyFilled = order.fabricConsumptions.some(r => r.dyedRate && parseFloat(r.dyedRate) > 0);
      return !hasAnyFilled;
    }
    return true;
  });
  const [showAllConsumptionArticles, setShowAllConsumptionArticles] = useState(false);
  const consumptionTableWrapRef = React.useRef(null);
  const consumptionSnapshotRef = React.useRef(null);
  const [collapsedBomHeight, setCollapsedBomHeight] = useState(0);

  // Sourced directly from Fabric Master (Shrinkage % allowance per fabric quality)
  const getFabricMasterShrinkage = (fabricQuality) => {
    let allFabrics = Array.isArray(masterFabricsList) && masterFabricsList.length > 0 ? [...masterFabricsList] : [];
    try {
      const stored = getStoredData('raindrop_fabrics_v1', null);
      if (Array.isArray(stored) && stored.length > 0) {
        allFabrics = [...allFabrics, ...stored];
      }
    } catch (e) { }
    if (Array.isArray(procurementFabrics) && procurementFabrics.length > 0) {
      allFabrics = [...allFabrics, ...procurementFabrics];
    }

    const fqClean = String(fabricQuality || '').toLowerCase().trim();
    if (!fqClean) return 3.5;

    // 1. Direct or fuzzy match with Fabric Master
    let matched = allFabrics.find(f => {
      const q = String(f.qualityName || f.quality_name || f.quality || f.name || '').toLowerCase().trim();
      const id = String(f.id || '').toLowerCase().trim();
      return (q && (q === fqClean || id === fqClean)) || (q && (fqClean.includes(q) || q.includes(fqClean)));
    });

    // 2. Check if order articles contain genuine shrinkage for this fabric
    if (!matched && Array.isArray(order?.articles)) {
      for (const art of order.articles) {
        if (Array.isArray(art.fabrics)) {
          const found = art.fabrics.find(f => {
            const fn = String(f.fabricQuality || f.fabricName || f.quality || '').toLowerCase().trim();
            return fn && (fn === fqClean || fqClean.includes(fn) || fn.includes(fqClean));
          });
          if (found) {
            const raw = found.defaultShrinkage !== undefined && found.defaultShrinkage !== null && found.defaultShrinkage !== ''
              ? found.defaultShrinkage
              : (found.shrinkage !== undefined && found.shrinkage !== null && found.shrinkage !== ''
                ? found.shrinkage
                : found.shrinkagePercent);
            if (raw !== undefined && raw !== null && raw !== '') {
              const parsed = parseFloat(String(raw).replace('%', ''));
              if (!isNaN(parsed) && parsed >= 0) return parsed;
            }
          }
        }
      }
    }

    // 3. If matched in Fabric Master, read shrinkage or defaultShrinkage
    if (matched) {
      const raw = matched.defaultShrinkage !== undefined && matched.defaultShrinkage !== null && matched.defaultShrinkage !== ''
        ? matched.defaultShrinkage
        : (matched.shrinkage !== undefined && matched.shrinkage !== null && matched.shrinkage !== ''
          ? matched.shrinkage
          : (matched.shrinkage_percent !== undefined ? matched.shrinkage_percent : matched.shrinkPct));
      if (raw !== undefined && raw !== null && raw !== '') {
        const parsed = parseFloat(String(raw).replace('%', ''));
        if (!isNaN(parsed) && parsed >= 0) return parsed;
      }
    }

    // 4. Keyword fallback matching genuine industry standards from Fabric Master presets
    if (fqClean.includes('modal') || fqClean.includes('satin')) {
      return 2.0; // Modal Satin Premium default shrinkage is 2.0%
    } else if (fqClean.includes('rayon') || fqClean.includes('reyon') || fqClean.includes('liva')) {
      return 4.5; // Rayon 14kg Liva default shrinkage is 4.5%
    } else if (fqClean.includes('cambric') || fqClean.includes('cambryc')) {
      return 4.0; // Cotton Cambric 60*60 is 4.0%
    } else if (fqClean.includes('cotton') || fqClean.includes('mulmul') || fqClean.includes('voile') || fqClean.includes('gey') || fqClean.includes('grey')) {
      return 3.5; // Grey Cotton Fabrics is 3.5%
    }

    return 3.5;
  };

  // Sourcing mode per article/fabric: { [key]: 'Greige' | 'Dyed' }
  const [articleSourcing, setArticleSourcing] = useState(() => {
    const init = {};
    if (order?.articleSourcing && typeof order.articleSourcing === 'object') {
      return { ...order.articleSourcing };
    }
    const arts = order?.articles || [{ name: 'Kurta' }, { name: 'Plazo' }];
    arts.forEach((a, i) => {
      const artName = a.name || i;
      if (Array.isArray(a.fabrics) && a.fabrics.length > 0) {
        a.fabrics.forEach(f => {
          const fn = f.fabricQuality || f.fabricName || '';
          const role = f.pieceLabel || f.role || '';
          const mode = (f.source || a.sourcing || 'Greige').toLowerCase().includes('dyed') ? 'Dyed' : 'Greige';
          if (role) init[`${artName}___${fn}___${role}`] = mode;
          if (fn) init[`${artName}_${fn}`] = mode;
        });
      } else {
        const mode = (a.sourcing || a.source || 'Greige').toLowerCase().includes('dyed') ? 'Dyed' : 'Greige';
        init[artName] = mode;
        init[i] = mode;
      }
    });
    return init;
  });

  const [isOrderSummaryMode, setIsOrderSummaryMode] = useState(false);

  // Fabric Consumption Rows state for interactive table (Demo 5 specification)
  const [consumptionRows, setConsumptionRows] = useState(() => {
    const resolveWidth = (val) => {
      if (!val || val === '—' || val === '-') return '';
      const clean = String(val).replace(/&quot;/g, '').replace(/"/g, '').trim();
      return clean ? `${clean}"` : '';
    };

    const isMockSample = !order || (!order.id && !order.styleName && (!order.articles || order.articles.length === 0));

    const colorHexMap = {
      'Charcoal': '#333333',
      'Green': '#228B22',
      'Ivory': '#FFFFF0',
      'Maroon': '#800000',
      'Navy Blue': '#000080',
      'Rust': '#B7410E',
      'Pastel Red': '#FF6961',
      'Rama Green': '#20B2AA',
      'Sea Green': '#2E8B57',
      'Teal': '#008080',
      'Wine': '#722F37',
      'Yellow': '#FFD700',
      'Standard': '#94a3b8'
    };

    const getCustomerPcs = (artName, colName) => {
      let sum = 0;
      if (Array.isArray(order?.customerOrders)) {
        const matchingArt = (order?.articles || []).find(a =>
          (a.name || '').trim().toLowerCase() === (artName || '').trim().toLowerCase() ||
          (a.id || '').trim().toLowerCase() === (artName || '').trim().toLowerCase()
        );
        const artId = matchingArt?.id || '';

        order.customerOrders.forEach(cust => {
          Object.entries(cust.sizeConfigs || {}).forEach(([key, cfg]) => {
            const kLow = key.toLowerCase();
            const aLow = (artName || '').toLowerCase();
            const cLow = (colName || '').toLowerCase();
            const matchesArt = (artId && key.startsWith(`${artId}_`)) || (aLow && kLow.includes(aLow));
            const matchesCol = (cLow === '' || kLow.endsWith(`_${cLow}`) || kLow.includes(cLow));

            if (matchesArt && matchesCol) {
              if (Array.isArray(cfg?.seriesConfigs)) {
                cfg.seriesConfigs.forEach(sc => {
                  Object.values(sc.sizeQtys || {}).forEach(q => {
                    sum += parseInt(q, 10) || 0;
                  });
                });
              } else if (cfg?.sizeQtys) {
                Object.values(cfg.sizeQtys || {}).forEach(q => {
                  sum += parseInt(q, 10) || 0;
                });
              }
            }
          });
        });
      }
      return sum;
    };

    const articles = (order?.articles && order.articles.length > 0)
      ? order.articles
      : (isMockSample ? [
        { name: 'Kurta', fabricQuality: '100/100 Mulmul', width: '44"', shrinkage: 4, bufferPercent: 10, totalPieces: 700, icon: '👘', consumption: 1.5 },
        { name: 'Pant', fabricQuality: '2.40/20s CF', width: '47"', shrinkage: 3.5, bufferPercent: 8, totalPieces: 700, icon: '👖', consumption: 3.0, sourcing: 'Dyed' },
        { name: 'Dupatta', fabricQuality: '60os Cambryc', width: '', shrinkage: 6, bufferPercent: 10, totalPieces: 400, icon: '🎀', consumption: 0.0 }
      ] : []);

    // Colors list from customer orders
    let colors = [];
    if (order?.customerOrders && order.customerOrders.length > 0) {
      order.customerOrders.forEach(c => {
        (c.selectedColors || []).forEach(col => {
          if (!colors.includes(col)) colors.push(col);
        });
      });
    }
    if (colors.length === 0 && Array.isArray(order?.colors) && order.colors.length > 0) {
      colors = [...order.colors];
    }
    if (colors.length === 0) {
      colors = isMockSample ? ['Charcoal', 'Green'] : ['Standard'];
    }

    // If order already has saved fabricConsumptions matching current customer order colours, initialize from them
    const hasStaleColors = Array.isArray(order?.customerOrders) && order.customerOrders.length > 0 &&
      Array.isArray(order?.fabricConsumptions) &&
      order.fabricConsumptions.some(fc => fc.colorName && !colors.some(c => c.toLowerCase() === String(fc.colorName).trim().toLowerCase()));

    if (!hasStaleColors && Array.isArray(order?.fabricConsumptions) && order.fabricConsumptions.length > 0) {
      const existingRows = order.fabricConsumptions
        .filter(fc => {
          const p = parseInt(fc.pcs !== undefined ? fc.pcs : fc.pieces, 10);
          return !isNaN(p) && p > 0;
        })
        .map((fc, idx) => {
          const artName = fc.articleName || fc.article || (order?.articles?.[idx]?.name) || (idx === 0 ? 'Kurta' : idx === 1 ? 'Pant' : 'Dupatta');
          const artIdx = fc.articleIndex !== undefined
            ? fc.articleIndex
            : (order?.articles ? order.articles.findIndex(a => a.name === artName) : idx);
          const art = (order?.articles && order.articles[artIdx]) || {};
          const artFab = (art.fabrics || []).find(f => (f.fabricQuality || f.fabricName || '').toLowerCase() === (fc.fabricQuality || '').toLowerCase()) || art.fabrics?.[0] || {};
          const fabQuality = fc.fabricQuality || fc.fabricName || artFab.fabricQuality || artFab.fabricName || artFab.quality || art.fabricQuality || '';

          let initialWidth = '';
          if (fc.width && fc.width !== '—') {
            initialWidth = resolveWidth(fc.width);
          } else if (resolveWidth(artFab.width)) {
            initialWidth = resolveWidth(artFab.width);
          }
          if (!initialWidth && order?.groupSelectedWidths && typeof order.groupSelectedWidths === 'object') {
            const k = `${artName}___${fabQuality}___${fc.role || ''}`;
            const gw = order.groupSelectedWidths[k];
            if (Array.isArray(gw) && gw[0]) {
              initialWidth = resolveWidth(gw[0]);
            } else if (typeof gw === 'string' && gw) {
              initialWidth = resolveWidth(gw);
            }
          }

          const masterShrink = getFabricMasterShrinkage(fabQuality);
          const shrink = masterShrink;
          const buf = parseFloat(fc.maxBuffer || fc.bufferPercent || fc.bufferPct || artFab.maxBuffer || artFab.bufferPercent || artFab.bufferPct || 2);

          const roleStr = (fc.role || artFab.pieceLabel || artFab.role || '').toLowerCase();
          const isMain = roleStr === 'main' || fc.isMainFabric || (Array.isArray(art.fabrics) && art.fabrics[0] === artFab);

          const rawPcs = fc.pcs !== undefined ? fc.pcs : fc.pieces;
          const parsedPcs = rawPcs !== undefined && rawPcs !== null && rawPcs !== '' ? parseInt(rawPcs, 10) : NaN;

          let finalPcs = 0;
          if (fc._userEditedPcs && !isNaN(parsedPcs)) {
            finalPcs = parsedPcs;
          } else if (!isNaN(parsedPcs) && parsedPcs > 0) {
            finalPcs = parsedPcs;
          } else {
            const custPcs = getCustomerPcs(artName, fc.colorName);
            finalPcs = custPcs > 0 ? custPcs : (art.totalPieces || 0);
          }

          let rawDyed = '';
          if (fc._userEditedDyed) {
            rawDyed = fc.dyedRate;
          }

          return {
            key: fc.key || `row_${idx}`,
            articleIndex: artIdx >= 0 ? artIdx : idx,
            articleName: artName,
            articleCode: artName.toUpperCase(),
            articleIcon: art.icon || art.emoji || (artName.toLowerCase().includes('kurta') ? '👘' : artName.toLowerCase().includes('pant') ? '👖' : artName.toLowerCase().includes('dupatta') ? '🎀' : '👕'),
            role: autoCapitalizeWords(fc.role || artFab.pieceLabel || artFab.role || 'Main'),
            fabricQuality: fabQuality,
            source: fc.source || artFab.source || (artName.toLowerCase().includes('pant') ? 'Dyed Fabric' : 'Greige Fabric'),
            width: initialWidth,
            colorName: fc.colorName || 'Standard',
            colorHex: fc.colorHex || '#94a3b8',
            dyedRate: rawDyed !== '' ? rawDyed : '',
            shrinkPct: shrink,
            bufferPct: buf,
            pcs: finalPcs,
            isMainFabric: isMain,
            locked: fc.locked !== undefined ? !!fc.locked : false,
            _userSelectedWidth: Boolean(initialWidth),
            _userEditedDyed: Boolean(rawDyed !== ''),
            _userEditedPcs: Boolean(fc._userEditedPcs)
          };
        });

      // Synchronize: check if any fabric requirement in order.articles is missing from existingRows
      articles.forEach((art, aIdx) => {
        const artName = art.name || (aIdx === 0 ? 'Kurta' : aIdx === 1 ? 'Pant' : 'Dupatta');
        const artFabrics = Array.isArray(art.fabrics) ? art.fabrics : [];
        if (artFabrics.length > 0) {
          artFabrics.forEach((artFab, fIdx) => {
            const fabName = artFab.fabricQuality || artFab.fabricName || artFab.quality || '';
            const role = autoCapitalizeWords(artFab.pieceLabel || artFab.role || (fIdx === 0 ? 'Main' : 'Outer'));

            const hasFabricRow = existingRows.some(r =>
              (r.articleName || '').toLowerCase() === artName.toLowerCase() &&
              (
                ((r.fabricQuality || '').toLowerCase() === fabName.toLowerCase() && fabName !== '') ||
                ((r.role || '').toLowerCase() === role.toLowerCase() && fIdx === 0)
              )
            );

            if (!hasFabricRow && fabName) {
              const existingArtRows = existingRows.filter(r => (r.articleName || '').toLowerCase() === artName.toLowerCase());
              const buyerArtCols = colors.filter(c => getCustomerPcs(artName, c) > 0);
              const hasExplicitOrderColors = Array.isArray(artFab.orderColors);
              const colsToUse = hasExplicitOrderColors
                ? artFab.orderColors.map(cName => ({ colorName: cName, colorHex: colorHexMap[cName] || '#94a3b8' }))
                : (existingArtRows.length > 0
                  ? Array.from(new Set(existingArtRows.map(r => r.colorName))).map(cName => {
                    const found = existingArtRows.find(r => r.colorName === cName);
                    return { colorName: cName, colorHex: found?.colorHex || colorHexMap[cName] || '#94a3b8' };
                  })
                  : (buyerArtCols.length > 0
                    ? buyerArtCols.map(cName => ({ colorName: cName, colorHex: colorHexMap[cName] || '#94a3b8' }))
                    : [{ colorName: 'Standard', colorHex: '#94a3b8' }]));

              colsToUse.forEach((cObj, cIdx) => {
                const custPcs = getCustomerPcs(artName, cObj.colorName);
                const pcsVal = (artFab.pcs !== undefined && artFab.pcs !== null && artFab.pcs !== '')
                  ? (parseInt(artFab.pcs, 10) || 0)
                  : (custPcs > 0 ? custPcs : (art.totalPieces || 0));

                if (pcsVal > 0) {
                  const masterShrink = getFabricMasterShrinkage(fabName);
                  const buf = parseFloat(artFab.maxBuffer || artFab.bufferPercent || artFab.bufferPct || 2);
                  const defaultDyed = '';

                  existingRows.push({
                    key: `${artName}_${fabName}_${role}_${cObj.colorName}_${fIdx}_${cIdx}_synth`,
                    articleIndex: aIdx,
                    articleName: artName,
                    articleCode: artName.toUpperCase(),
                    articleIcon: art.icon || art.emoji || (artName.toLowerCase().includes('kurta') ? '👘' : artName.toLowerCase().includes('pant') ? '👖' : artName.toLowerCase().includes('dupatta') ? '🎀' : '👕'),
                    role: role,
                    fabricQuality: fabName,
                    source: artFab.source || art.sourcing || (artName.toLowerCase().includes('pant') ? 'Dyed Fabric' : 'Greige Fabric'),
                    width: resolveWidth(artFab.width) || '',
                    colorName: cObj.colorName,
                    colorHex: cObj.colorHex,
                    dyedRate: defaultDyed,
                    shrinkPct: masterShrink,
                    bufferPct: buf,
                    pcs: pcsVal,
                    isMainFabric: fIdx === 0 || role.toLowerCase() === 'main',
                    locked: false,
                    _userSelectedWidth: Boolean(resolveWidth(artFab.width)),
                    _userEditedDyed: Boolean(defaultDyed !== ''),
                    _userEditedPcs: false
                  });
                }
              });
            }
          });
        }
      });

      // Sort rows so fabrics belonging to the same article stay together in order of order.articles
      const artOrderMap = new Map();
      articles.forEach((a, i) => artOrderMap.set((a.name || '').toLowerCase(), i));

      existingRows.sort((a, b) => {
        const aIdx = artOrderMap.has((a.articleName || '').toLowerCase()) ? artOrderMap.get((a.articleName || '').toLowerCase()) : 999;
        const bIdx = artOrderMap.has((b.articleName || '').toLowerCase()) ? artOrderMap.get((b.articleName || '').toLowerCase()) : 999;
        if (aIdx !== bIdx) return aIdx - bIdx;
        const aIsMain = a.isMainFabric ? 0 : 1;
        const bIsMain = b.isMainFabric ? 0 : 1;
        if (aIsMain !== bIsMain) return aIsMain - bIsMain;
        return (a.articleIndex || 0) - (b.articleIndex || 0);
      });

      return existingRows;
    }

    const rows = [];
    articles.forEach((art, aIdx) => {
      const artName = art.name || (aIdx === 0 ? 'Kurta' : aIdx === 1 ? 'Pant' : 'Dupatta');
      const fabricsToIterate = (Array.isArray(art.fabrics) && art.fabrics.length > 0)
        ? art.fabrics
        : (isMockSample
          ? [{
            fabricQuality: art.fabricQuality || (aIdx === 0 ? '100/100 Mulmul' : aIdx === 1 ? '2.40/20s CF' : '60os Cambryc'),
            role: 'Main',
            width: art.width,
            source: art.sourcing || art.source,
            shrinkage: art.shrinkage,
            consumption: art.consumption
          }]
          : (art.fabricQuality ? [{
            fabricQuality: art.fabricQuality,
            role: 'Main',
            width: art.width,
            source: art.sourcing || art.source,
            shrinkage: art.shrinkage,
            consumption: art.consumption
          }] : []));

      fabricsToIterate.forEach((artFab, fIdx) => {
        const fabName = (artFab.fabricQuality || artFab.fabricName || artFab.quality || art.fabricQuality || (isMockSample ? (aIdx === 0 ? '100/100 Mulmul' : aIdx === 1 ? '2.40/20s CF' : '60os Cambryc') : '')).trim();
        if (!fabName) return;
        const role = autoCapitalizeWords(artFab.pieceLabel || artFab.role || (fIdx === 0 ? 'Main' : 'Outer'));
        const source = artFab.source || art.sourcing || (artName.toLowerCase().includes('pant') ? 'Dyed Fabric' : 'Greige Fabric');

        const initialWidth = resolveWidth(artFab.width) || '';

        const masterShrink = getFabricMasterShrinkage(fabName);
        const shrinkVal = masterShrink;
        const bufferVal = parseFloat(artFab.maxBuffer || artFab.bufferPercent || artFab.bufferPct || 2);
        const defaultDyed = '';

        // Render using the selected order/article colours for this fabric; if orderColors is explicitly empty ([]), do not auto-show in next step
        const artColors = colors.filter(c => getCustomerPcs(artName, c) > 0);
        const hasExplicitOrderColors = Array.isArray(artFab.orderColors);
        const colorsForThisFab = hasExplicitOrderColors
          ? artFab.orderColors.filter(oc => artColors.length === 0 || artColors.some(ac => ac.toLowerCase() === oc.toLowerCase()))
          : (artColors.length > 0 ? artColors : [colors[0] || 'Standard']);

        const masterCols = getStoredColorsMaster() || [];
        const resolveColorHex = (cName) => {
          const m = masterCols.find(mc => (mc.name || '').trim().toLowerCase() === (cName || '').trim().toLowerCase());
          if (m?.hex || m?.hexCode) return m.hex || m.hexCode;
          return colorHexMap[cName] || '#94a3b8';
        };

        colorsForThisFab.forEach((col, cIdx) => {
          const custPcs = getCustomerPcs(artName, col);
          if (custPcs <= 0 && artColors.length > 0) return;
          const isMainFabric = fIdx === 0 || (role || '').toLowerCase() === 'main';
          const pcsVal = (artFab.pcs !== undefined && artFab.pcs !== null && artFab.pcs !== '')
            ? (parseInt(artFab.pcs, 10) || 0)
            : (custPcs > 0 ? custPcs : (art.totalPieces || 0));

          const colCfg = artFab.colourConfigs?.[col]
            || Object.entries(artFab.colourConfigs || {}).find(([k]) => k.trim().toLowerCase() === (col || '').trim().toLowerCase())?.[1]
            || null;
          rows.push({
            key: `${artName}_${fabName}_${role}_${col}_${fIdx}_${cIdx}`,
            articleIndex: aIdx,
            articleName: artName,
            articleCode: (artName || '').toUpperCase(),
            articleIcon: art.icon || art.emoji || (artName.toLowerCase().includes('kurta') ? '👘' : artName.toLowerCase().includes('pant') ? '👖' : artName.toLowerCase().includes('dupatta') ? '🎀' : '👕'),
            role: role,
            fabricQuality: fabName,
            process: (colCfg?.process || artFab.process || '').trim(),
            fabricColor: (colCfg?.colour || artFab.color || artFab.colorName || '').trim(),
            source: source,
            width: initialWidth,
            colorName: col,
            colorHex: resolveColorHex(col),
            dyedRate: defaultDyed,
            shrinkPct: shrinkVal,
            bufferPct: bufferVal,
            pcs: pcsVal,
            isMainFabric: isMainFabric,
            locked: false
          });
        });
      });
    });

    return rows;
  });

  if (!order) return null;

  const getCustomersForArticleColor = (artName, colName) => {
    const names = [];
    if (Array.isArray(order?.customerOrders)) {
      const matchingArt = (order?.articles || []).find(a =>
        (a.name || '').trim().toLowerCase() === (artName || '').trim().toLowerCase() ||
        (a.id || '').trim().toLowerCase() === (artName || '').trim().toLowerCase()
      );
      const artId = matchingArt?.id || '';
      order.customerOrders.forEach((cust, idx) => {
        let custSum = 0;
        Object.entries(cust.sizeConfigs || {}).forEach(([key, cfg]) => {
          const kLow = key.toLowerCase();
          const aLow = (artName || '').toLowerCase();
          const cLow = (colName || '').toLowerCase();
          const matchesArt = (artId && key.startsWith(`${artId}_`)) || (aLow && kLow.includes(aLow));
          const matchesCol = (cLow === '' || kLow.endsWith(`_${cLow}`) || kLow.includes(cLow));
          if (matchesArt && matchesCol) {
            if (Array.isArray(cfg?.seriesConfigs)) {
              cfg.seriesConfigs.forEach(sc => {
                Object.values(sc.sizeQtys || {}).forEach(q => { custSum += parseInt(q, 10) || 0; });
              });
            } else if (cfg?.sizeQtys) {
              Object.values(cfg.sizeQtys || {}).forEach(q => { custSum += parseInt(q, 10) || 0; });
            }
          }
        });
        if (custSum > 0) {
          names.push({
            name: autoCapitalizeWords(cust.customerName || cust.name || `Customer ${idx + 1}`),
            pcs: custSum
          });
        }
      });
    }
    return names;
  };

  // Format date helper: returns DD/MM/YYYY
  const formatDate = (dateStr) => {
    if (!dateStr) {
      const now = new Date();
      return `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
    }
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    } catch (e) {
      return dateStr;
    }
  };

  // Customers calculations
  const customerList = useMemo(() => {
    if (order.customerOrders && order.customerOrders.length > 0) return order.customerOrders;
    if (order.customers && order.customers.length > 0) return order.customers;
    return [];
  }, [order]);

  const customerCount = customerList.length;

  // Colors calculations
  const { totalColorsCount, uniqueColorsCount } = useMemo(() => {
    let allCols = [];
    (order.customerOrders || []).forEach((c) => {
      if (Array.isArray(c.selectedColors)) {
        allCols.push(...c.selectedColors);
      }
    });
    if (allCols.length === 0) {
      consumptionRows.forEach((fc) => {
        if (fc.colorName && fc.colorName !== 'Standard' && fc.colorName !== '—' && !allCols.includes(fc.colorName)) allCols.push(fc.colorName);
      });
    }
    const unique = new Set(allCols);
    return {
      totalColorsCount: allCols.length,
      uniqueColorsCount: unique.size
    };
  }, [order, consumptionRows]);

  const articlesList = useMemo(() => {
    const list = [];
    const seen = new Set();
    const rawArticles = Array.isArray(order?.articles) && order.articles.length > 0 ? order.articles : [];
    const totalOrderGarments = parseInt(order?.totalGarments, 10) || 0;

    const add = (item) => {
      const name = (item.name || item.articleName || '').trim();
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());

        let finalPieces = 0;
        let piecesDetermined = false;

        // 1. Authoritative: Compute directly from customerOrders sizeConfigs if available
        if (Array.isArray(order?.customerOrders) && order.customerOrders.some(c => c.sizeConfigs && Object.keys(c.sizeConfigs).length > 0)) {
          let sumCfg = 0;
          let hasMatchingCfg = false;
          order.customerOrders.forEach(cust => {
            Object.entries(cust.sizeConfigs || {}).forEach(([key, cfg]) => {
              const matchesArt = (item.id && key.startsWith(`${item.id}_`)) ||
                (name && key.toLowerCase().includes(name.toLowerCase()));
              if (matchesArt && cfg) {
                hasMatchingCfg = true;
                if (Array.isArray(cfg?.seriesConfigs)) {
                  cfg.seriesConfigs.forEach(sc => {
                    Object.values(sc.sizeQtys || {}).forEach(q => {
                      sumCfg += parseInt(q, 10) || 0;
                    });
                  });
                } else if (cfg?.sizeQtys) {
                  Object.values(cfg.sizeQtys || {}).forEach(q => {
                    sumCfg += parseInt(q, 10) || 0;
                  });
                }
              }
            });
          });
          if (hasMatchingCfg) {
            finalPieces = sumCfg;
            piecesDetermined = true;
          }
        }

        // 2. Authoritative: check item.totalPieces from order.articles if defined
        if (!piecesDetermined && item.totalPieces !== undefined && item.totalPieces !== null) {
          const rawPieces = parseInt(item.totalPieces, 10);
          if (!isNaN(rawPieces)) {
            finalPieces = rawPieces;
            piecesDetermined = true;
          }
        }

        // 3. Compute from fabricConsumptions GROUPED BY COLOR
        if (!piecesDetermined && Array.isArray(order?.fabricConsumptions) && order.fabricConsumptions.length > 0) {
          const matchingFc = order.fabricConsumptions.filter(
            fc => (fc.articleName || fc.article || '').toLowerCase().trim() === name.toLowerCase()
          );
          if (matchingFc.length > 0) {
            const colorMap = new Map();
            matchingFc.forEach(fc => {
              const cKey = (fc.colorName || 'standard').toLowerCase().trim();
              if (!colorMap.has(cKey)) {
                colorMap.set(cKey, parseInt(fc.pcs || fc.pieces, 10) || 0);
              }
            });
            finalPieces = Array.from(colorMap.values()).reduce((sum, p) => sum + p, 0);
            piecesDetermined = true;
          }
        }

        // 4. Fallback: ONLY for single-article legacy orders
        if (!piecesDetermined && rawArticles.length === 1 && totalOrderGarments > 0) {
          finalPieces = totalOrderGarments;
        }

        list.push({
          id: item.id || `ART-${seen.size}`,
          name: name,
          fabricQuality: item.fabricQuality || item.fabricName || '',
          fabrics: item.fabrics || [],
          avgGarmentLength: item.avgGarmentLength || item.avgLength || '',
          totalPieces: finalPieces
        });
      }
    };

    if (rawArticles.length > 0) {
      rawArticles.forEach(add);
    }
    if (Array.isArray(order?.fabricConsumptions)) {
      order.fabricConsumptions.forEach(fc => add({ name: fc.articleName || fc.article, fabricQuality: fc.fabricQuality, totalPieces: fc.pcs }));
    }
    if (Array.isArray(consumptionRows)) {
      consumptionRows.forEach(r => add({ name: r.articleName, fabricQuality: r.fabricQuality, totalPieces: r.pcs }));
    }
    // Only display articles with actual quantities (> 0 pcs), or return [] if order has 0 buyers & 0 garments
    const withPieces = list.filter(art => (parseInt(art.totalPieces, 10) || 0) > 0);
    if (withPieces.length > 0) return withPieces;
    if ((order?.customerOrders || []).length === 0 && totalOrderGarments === 0) return [];
    return list;
  }, [order, consumptionRows]);

  const articlesCount = articlesList.length;
  const mainArticlesList = Array.isArray(order?.mainArticles) && order.mainArticles.length > 0
    ? order.mainArticles
    : (order?.mainArticle ? [order.mainArticle] : []);
  const mainArticleName = mainArticlesList.join(', ');
  const mainArticlesSum = mainArticlesList.length > 0
    ? articlesList
      .filter(a => mainArticlesList.some(ma => ma.toLowerCase() === (a.name || '').toLowerCase()))
      .reduce((s, a) => s + (parseInt(a.totalPieces, 10) || 0), 0)
    : 0;
  const totalQty = mainArticlesSum > 0
    ? mainArticlesSum
    : (parseInt(order.totalGarments, 10) || 0);

  const [expandedCarriedColours, setExpandedCarriedColours] = useState({});

  const carriedForwardSummary = useMemo(() => {
    const colourGroups = {};
    const colourOrder = [];
    const customers = Array.isArray(order?.customerOrders) ? order.customerOrders : [];
    const artNameById = {};
    (order?.articles || []).forEach(a => {
      if (a.id) artNameById[a.id] = a.name;
      if (a.name) artNameById[a.name] = a.name;
    });

    customers.forEach((cust, cIdx) => {
      const bName = cust.customerName || `Buyer ${cIdx + 1}`;
      const bId = cust.customerId || `b-${cIdx}`;
      const cols = Array.isArray(cust.selectedColors) ? cust.selectedColors : [];
      const sizeConfigs = cust.sizeConfigs || {};

      cols.forEach(col => {
        const cleanCol = (col || '').trim();
        if (!cleanCol) return;

        const buyerArticles = [];
        const buyerSizesSet = new Set();
        const buyerRows = {};

        Object.entries(sizeConfigs).forEach(([scKey, scVal]) => {
          if (!scKey.toLowerCase().endsWith(`_${cleanCol.toLowerCase()}`)) return;
          const artPrefix = scKey.slice(0, scKey.length - cleanCol.length - 1);
          const artName = artNameById[artPrefix] || artPrefix;
          if (!buyerArticles.includes(artName)) buyerArticles.push(artName);
          if (!buyerRows[artName]) buyerRows[artName] = { cells: {}, total: 0 };

          const scList = Array.isArray(scVal?.seriesConfigs) ? scVal.seriesConfigs : [{ sizeQtys: scVal?.sizeQtys || {} }];
          scList.forEach(sc => {
            Object.entries(sc.sizeQtys || {}).forEach(([sz, q]) => {
              const numQ = parseInt(q, 10) || 0;
              buyerSizesSet.add(sz);
              buyerRows[artName].cells[sz] = (buyerRows[artName].cells[sz] || 0) + numQ;
              buyerRows[artName].total += numQ;
            });
          });
        });

        if (buyerArticles.length === 0) return;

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
        const buyerSizes = Array.from(buyerSizesSet);
        buyerSizes.forEach(sz => grp.sizesSet.add(sz));

        buyerArticles.forEach(art => {
          if (!grp.articlesOrder.includes(art)) grp.articlesOrder.push(art);
          if (!grp.combinedRows[art]) grp.combinedRows[art] = { cells: {}, total: 0 };
          buyerSizes.forEach(sz => {
            const v = buyerRows[art]?.cells[sz];
            if (v !== undefined) {
              grp.combinedRows[art].cells[sz] = (grp.combinedRows[art].cells[sz] || 0) + v;
              grp.combinedRows[art].total += v;
            }
          });
        });

        grp.buyerBreakdowns.push({
          buyerId: bId,
          buyerName: bName,
          sizes: buyerSizes,
          articles: buyerArticles,
          rows: buyerRows
        });
      });
    });

    return { colourGroups, colourOrder };
  }, [order]);

  const toggleArticleAccordion = (idx) => {
    setExpandedArticles((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleUpdateDyedRate = (idx, val) => {
    const num = parseFloat(val) || 0;
    setConsumptionRows((prev) => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], dyedRate: num };
      return updated;
    });
  };

  const handleUpdateWidth = (idx, val) => {
    setConsumptionRows((prev) => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], width: val };
      return updated;
    });
  };

  const toggleSourcing = (artIdx, mode) => {
    setArticleSourcing(prev => ({ ...prev, [artIdx]: mode }));
  };

  const handleSaveConsumption = () => {
    setHasDetailUnsavedChanges(false);
    setShowAllConsumptionArticles(false);
    const currentScroll = typeof window !== 'undefined' ? window.scrollY : 0;
    const totalDyedCalculated = consumptionRows.reduce((sum, r) => {
      const dyedRate = parseFloat(r.dyedRate) || 0;
      const pcs = parseInt(r.pcs, 10) || 0;
      return sum + (dyedRate * pcs);
    }, 0);
    const totalGreigeCalculated = consumptionRows.reduce((sum, r) => {
      const groupKey = `${r.articleName}___${r.fabricQuality}___${r.role}`;
      const sourcingKey = `${r.articleName}_${r.fabricQuality}`;
      const artSourcing = (articleSourcing[groupKey] || articleSourcing[sourcingKey] || r.source || 'Greige').toLowerCase();
      const isDyed = artSourcing.includes('dyed');
      const dyedRate = parseFloat(r.dyedRate) || 0;
      const masterShrink = getFabricMasterShrinkage(r.fabricQuality);
      const shrink = isDyed ? 0 : masterShrink;
      const greigeRate = isDyed ? dyedRate : (shrink < 100 ? dyedRate * (1 + shrink / 100) : dyedRate);
      const pcs = parseInt(r.pcs, 10) || 0;
      return sum + (greigeRate * pcs);
    }, 0);

    const updatedArticles = Array.isArray(order.articles) ? order.articles.map(art => {
      const artName = art.name;
      const setupMatch = articleSetupList.find(s => s.id === art.id || (s.name || '').toLowerCase() === (artName || '').toLowerCase());
      const sourceFabrics = setupMatch
        ? setupMatch.roles.map(r => ({
          id: r.id,
          role: r.role || '',
          pieceLabel: r.role || '',
          fabricQuality: r.quality || '',
          fabricName: r.quality || '',
          orderColors: Array.isArray(r.orderColors) ? r.orderColors : undefined,
          colourConfigs: (r.colourConfigs && typeof r.colourConfigs === 'object') ? r.colourConfigs : (art.fabrics?.find(af => af.id === r.id)?.colourConfigs || undefined),
          color: r.colour || 'Self',
          colorName: r.colour || 'Self',
          process: r.process || ''
        }))
        : (art.fabrics || []);
      const updatedFabrics = sourceFabrics.map(f => {
        const matchRow = consumptionRows.find(r =>
          (r.articleName || '').toLowerCase() === (artName || '').toLowerCase() &&
          (!f.fabricQuality || (r.fabricQuality || '').toLowerCase() === (f.fabricQuality || '').toLowerCase())
        );
        if (matchRow && matchRow.width) {
          return { ...f, width: matchRow.width };
        }
        return f;
      });
      return {
        ...art,
        avgLength: setupMatch ? setupMatch.avgLengthIn : art.avgLength,
        avgGarmentLength: setupMatch ? setupMatch.avgLengthIn : art.avgGarmentLength,
        fabricQuality: updatedFabrics[0]?.fabricQuality || art.fabricQuality || '',
        fabrics: updatedFabrics
      };
    }) : order.articles;

    const updatedOrder = {
      ...order,
      fabricConsumptions: consumptionRows,
      articles: updatedArticles,
      widthDyedRates,
      customMarketRates,
      groupSelectedWidths,
      groupPoWidths,
      accessories: addedAccessories,
      totalFabricGreige: parseFloat(totalGreigeCalculated.toFixed(1)) || order.totalFabricGreige || 0,
      totalFabricDyed: parseFloat(totalDyedCalculated.toFixed(1)) || order.totalFabricDyed || 0,
      articleSourcing,
      isSummarySaved: true
    };

    const loggedUser = (() => {
      try {
        const s = localStorage.getItem('erp_user');
        return s ? JSON.parse(s) : null;
      } catch (e) { return null; }
    })();

    if (loggedUser && !isUserAdmin(loggedUser) && (confirmed || order?.isSummarySaved)) {
      const changes = [];
      if ((order.totalFabricDyed || 0) !== (updatedOrder.totalFabricDyed || 0)) {
        changes.push(`Total Dyed: ${order.totalFabricDyed || 0}m → ${updatedOrder.totalFabricDyed || 0}m`);
      }
      if ((order.totalFabricGreige || 0) !== (updatedOrder.totalFabricGreige || 0)) {
        changes.push(`Total Greige: ${order.totalFabricGreige || 0}m → ${updatedOrder.totalFabricGreige || 0}m`);
      }
      if (changes.length === 0) {
        changes.push('Updated Fabric Consumption & Rates');
      }
      addApprovalSubmission({
        moduleName: 'Sales Orders',
        recordId: order.id,
        title: `Consumption Edit Approval: ${order.styleName || order.id} (#${order.id})`,
        details: changes.join(' • '),
        changes,
        proposedOrder: updatedOrder,
        submittedByName: loggedUser.name || 'Staff',
        submittedByEmail: loggedUser.email || ''
      });
      handleCancelConsumption();
      setToastMessage('Changes sent to Admin for approval! They will save once Admin approves.');
      setShowToast(true);
      setTimeout(() => setShowToast(false), 3500);
      return;
    }

    const saved = getStoredData('erp_sales_orders_v1', []);
    const updated = [updatedOrder, ...saved.filter(o => o.id !== updatedOrder.id)];
    setStoredData('erp_sales_orders_v1', updated);
    syncLinkedProcessPOsWithOrder(updatedOrder);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new Event('erp_orders_updated'));
      window.dispatchEvent(new CustomEvent('erp_sales_order_updated', { detail: updatedOrder }));
    }

    if (onUpdateOrder) {
      onUpdateOrder(updatedOrder);
    }

    setIsConsumptionEditing(false);
    setToastMessage('Fabric consumption details saved successfully!');
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  };

  const syncConsumptionRowsFromArticleSetup = (nextSetup) => {
    setArticleSetupList(nextSetup);

    const orderColors = [];
    if (Array.isArray(order?.customerOrders)) {
      order.customerOrders.forEach(c => {
        (c.selectedColors || []).forEach(col => {
          if (col && !orderColors.includes(col)) orderColors.push(col);
        });
      });
    }
    if (orderColors.length === 0) orderColors.push('Standard');

    setConsumptionRows(prevRows => {
      const nextRows = [];
      nextSetup.forEach(artCfg => {
        const artName = artCfg.name || 'Article';
        const avgIn = parseFloat(artCfg.avgLengthIn) || 0;
        const autoDyed = avgIn > 0 ? Number((avgIn / 39.37).toFixed(2)) : 0;

        (artCfg.roles || []).forEach(roleObj => {
          const fabQuality = (roleObj.quality || '').trim();
          if (!fabQuality) return;

          const roleName = (roleObj.role || '').trim();
          const roleColour = (roleObj.colour || 'Self').trim();
          const isSelf = !roleColour || roleColour === 'Self' || roleColour === 'All Colours';
          const targetColors = isSelf
            ? orderColors.filter(col => getCustomerPcs(artName, col) > 0 || orderColors.length === 1)
            : [roleColour];
          const finalColors = targetColors.length > 0 ? targetColors : orderColors;

          finalColors.forEach(colName => {
            const existing = prevRows.find(r =>
              (r.articleName || '').toLowerCase() === artName.toLowerCase() &&
              (r.colorName || '').toLowerCase() === colName.toLowerCase() &&
              ((r.roleId && r.roleId === roleObj.id) ||
                ((r.fabricQuality || '').toLowerCase() === fabQuality.toLowerCase() &&
                  (r.role || '').toLowerCase() === roleName.toLowerCase()))
            );
            const pcs = getCustomerPcs(artName, colName) || (finalColors.length === 1 ? (Number(order?.articles?.find(a => a.name === artName)?.totalPieces) || 0) : 0);
            const existingDyed = parseFloat(existing?.dyedRate) || 0;
            const dyedRate = autoDyed > 0 ? autoDyed : existingDyed;
            const masterShrink = getFabricMasterShrinkage(fabQuality);
            const greigeRate = Number((dyedRate * (1 + masterShrink / 100)).toFixed(2));

            nextRows.push({
              ...(existing || {}),
              key: existing?.key || `${artName}_${roleObj.id}_${colName}`,
              roleId: roleObj.id,
              articleName: artName,
              fabricQuality: fabQuality,
              role: roleName,
              process: roleObj.process || '',
              colorName: colName,
              colorHex: existing?.colorHex || '#6366f1',
              width: existing?.width || '',
              pcs,
              dyedRate,
              dyedPerPiece: dyedRate,
              greigeRate,
              totalDyed: Number((dyedRate * pcs).toFixed(2)),
              totalGreige: Number((greigeRate * pcs).toFixed(2))
            });
          });
        });
      });
      return nextRows;
    });
  };

  const captureConsumptionSnapshot = () => {
    consumptionSnapshotRef.current = JSON.parse(JSON.stringify({
      consumptionRows: consumptionRows || [],
      widthDyedRates: widthDyedRates || {},
      groupSelectedWidths: groupSelectedWidths || {},
      groupPoWidths: groupPoWidths || {},
      customMarketRates: customMarketRates || {},
      articleSourcing: articleSourcing || {}
    }));
  };

  useEffect(() => {
    if (isConsumptionEditing && !consumptionSnapshotRef.current) {
      captureConsumptionSnapshot();
    }
  }, []);

  const handleCancelConsumption = () => {
    const snap = consumptionSnapshotRef.current;
    if (snap) {
      setConsumptionRows(snap.consumptionRows || []);
      setWidthDyedRates(snap.widthDyedRates || {});
      setGroupSelectedWidths(snap.groupSelectedWidths || {});
      setGroupPoWidths(snap.groupPoWidths || {});
      setCustomMarketRates(snap.customMarketRates || {});
      setArticleSourcing(snap.articleSourcing || {});
    } else {
      if (Array.isArray(order?.fabricConsumptions) && order.fabricConsumptions.length > 0) {
        setConsumptionRows([...order.fabricConsumptions]);
      }
      setWidthDyedRates(order?.widthDyedRates && typeof order.widthDyedRates === 'object' ? { ...order.widthDyedRates } : {});
      setGroupSelectedWidths(order?.groupSelectedWidths && typeof order.groupSelectedWidths === 'object' ? { ...order.groupSelectedWidths } : {});
      setGroupPoWidths(order?.groupPoWidths && typeof order.groupPoWidths === 'object' ? { ...order.groupPoWidths } : {});
      setCustomMarketRates(order?.customMarketRates && typeof order.customMarketRates === 'object' ? { ...order.customMarketRates } : {});
      setArticleSourcing(order?.articleSourcing && typeof order.articleSourcing === 'object' ? { ...order.articleSourcing } : {});
    }
    setIsConsumptionEditing(false);
    setShowRateCalculation(false);
    setToastMessage('Changes cancelled.');
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2000);
  };

  const handleToggleArticleSourcing = (artName, mode, fabricQuality, role) => {
    setArticleSourcing(prev => {
      const next = { ...prev };
      if (fabricQuality) {
        const groupKey = `${artName}___${fabricQuality}___${role || ''}`;
        const fabricKey = `${artName}_${fabricQuality}`;
        next[groupKey] = mode;
        next[fabricKey] = mode;
      } else {
        next[artName] = mode;
        Object.keys(next).forEach(k => {
          if (k === artName || k.startsWith(`${artName}___`) || k.startsWith(`${artName}_`)) {
            next[k] = mode;
          }
        });
      }
      return next;
    });

    setConsumptionRows(prev => prev.map(r => {
      const matchArt = (r.articleName || '').toLowerCase() === (artName || '').toLowerCase();
      const matchFab = !fabricQuality || r.fabricQuality === fabricQuality;
      const matchRole = !role || !r.role || r.role.toLowerCase() === role.toLowerCase();
      if (matchArt && matchFab && matchRole) {
        return {
          ...r,
          source: mode === 'Dyed' ? 'Dyed Fabric' : 'Greige Fabric'
        };
      }
      return r;
    }));
  };

  // Multi-width and width-specific dyed rate storage
  const [widthDyedRates, setWidthDyedRates] = useState(() => {
    const initial = {};
    if (order?.widthDyedRates && typeof order.widthDyedRates === 'object') {
      Object.assign(initial, order.widthDyedRates);
    }
    const rows = Array.isArray(order?.fabricConsumptions) ? order.fabricConsumptions : [];
    rows.forEach(r => {
      if (r.articleName && r.width && r.dyedRate !== undefined && r.dyedRate !== null) {
        const k = `${r.articleName}___${r.fabricQuality || ''}___${r.role || ''}___${r.width}`;
        if (initial[k] === undefined) {
          initial[k] = r.dyedRate;
        }
      }
    });
    return initial;
  });

  // Multi-select width storage per article fabric group
  const [groupSelectedWidths, setGroupSelectedWidths] = useState(() => {
    const initial = {};
    if (order?.groupSelectedWidths && typeof order.groupSelectedWidths === 'object') {
      Object.assign(initial, order.groupSelectedWidths);
    }
    const rows = Array.isArray(order?.fabricConsumptions) ? order.fabricConsumptions : [];
    rows.forEach(r => {
      if (r.articleName && r.width && r.width !== '—') {
        const k = `${r.articleName}___${r.fabricQuality || ''}___${r.role || ''}`;
        if (!initial[k]) {
          initial[k] = [r.width];
        } else if (!initial[k].includes(r.width)) {
          initial[k].push(r.width);
        }
      }
    });
    return initial;
  });

  // Dedicated PO Width storage per article fabric group (the width selected for Print / Process PO)
  const [groupPoWidths, setGroupPoWidths] = useState(() => {
    const initial = {};
    if (order?.groupPoWidths && typeof order.groupPoWidths === 'object') {
      Object.assign(initial, order.groupPoWidths);
    }
    const rows = Array.isArray(order?.fabricConsumptions) ? order.fabricConsumptions : [];
    rows.forEach(r => {
      const k = `${r.articleName}___${r.fabricQuality || ''}___${r.role || ''}`;
      if (!initial[k] && r._userSelectedWidth && r.poWidth && r.poWidth !== '—' && r.poWidth !== '-') {
        initial[k] = r.poWidth;
      }
    });
    return initial;
  });

  useEffect(() => {
    if (showAllConsumptionArticles) {
      setCollapsedBomHeight(0);
      return;
    }
    const wrap = consumptionTableWrapRef.current;
    if (!wrap) return;
    const secondRows = wrap.querySelectorAll('tbody tr[data-bom-article-idx="1"]');
    if (!secondRows || secondRows.length === 0) {
      setCollapsedBomHeight(0);
      return;
    }
    const firstRow = secondRows[0];
    const lastRow = secondRows[secondRows.length - 1];
    const secondTop = firstRow.offsetTop;
    const secondBottom = lastRow.offsetTop + lastRow.offsetHeight;
    const halfCut = Math.round(secondTop + Math.max(32, (secondBottom - secondTop) * 0.58));
    setCollapsedBomHeight(halfCut);
  }, [isConsumptionEditing, showAllConsumptionArticles, consumptionRows, groupSelectedWidths, groupPoWidths]);

  // State to manage which fabric group has its width popover open
  const [activeWidthDropdownKey, setActiveWidthDropdownKey] = useState(null);
  const [widthDropdownPos, setWidthDropdownPos] = useState(null);
  const [activeWidthGroupData, setActiveWidthGroupData] = useState(null);

  const handleOpenWidthDropdown = (e, gKey, groupData) => {
    e.stopPropagation();
    if (activeWidthDropdownKey === gKey) {
      setActiveWidthDropdownKey(null);
      setWidthDropdownPos(null);
      setActiveWidthGroupData(null);
    } else {
      const rect = e.currentTarget.getBoundingClientRect();
      const estHeight = 290;
      const showAbove = rect.bottom + estHeight > window.innerHeight && rect.top > estHeight;
      const topPos = showAbove ? Math.max(10, rect.top - estHeight) : Math.min(window.innerHeight - estHeight, rect.bottom + 6);
      const leftPos = Math.min(Math.max(130, rect.left + rect.width / 2), window.innerWidth - 140);
      setWidthDropdownPos({ top: topPos, left: leftPos });
      setActiveWidthDropdownKey(gKey);
      setActiveWidthGroupData(groupData);
    }
  };

  const getSelectedWidthsForGroup = (grp, options = []) => {
    const k = `${grp.articleName}___${grp.fabricQuality || ''}___${grp.role || ''}`;
    const stored = Array.isArray(groupSelectedWidths[k]) ? groupSelectedWidths[k].filter(w => w && w !== '—') : [];
    const poVal = groupPoWidths[k];
    const poList = Array.isArray(poVal)
      ? poVal.filter(w => w && w !== '—')
      : (typeof poVal === 'string' && poVal && poVal !== '—' ? [poVal] : []);

    // In Saved / View mode (!isConsumptionEditing):
    // Preserve and display all selected widths (alongside any designated PO widths).
    if (!isConsumptionEditing) {
      if (stored.length > 0) {
        const merged = [...stored];
        poList.forEach(w => {
          if (!merged.includes(w)) merged.push(w);
        });
        return merged;
      }
      if (poList.length > 0) {
        return poList;
      }
      if (grp.width && grp.width !== '—') {
        return [grp.width];
      }
      return [];
    }

    // In Edit mode (isConsumptionEditing === true):
    // Return all selected widths so user can edit rates, add/remove widths, or switch PO width!
    if (stored.length > 0) {
      return stored;
    }
    if (poList.length > 0) {
      return poList;
    }
    if (grp.width && grp.width !== '—' && (options.length === 0 || options.includes(grp.width))) {
      return [grp.width];
    }
    return [];
  };

  const getPOWidthsForGroup = (grp) => {
    const k = `${grp.articleName}___${grp.fabricQuality || ''}___${grp.role || ''}`;
    const val = groupPoWidths[k];
    if (Array.isArray(val)) return val.filter(w => w && w !== '—');
    if (typeof val === 'string' && val && val !== '—') return [val];
    return [];
  };

  const getPOWidthForGroup = (grp) => {
    const list = getPOWidthsForGroup(grp);
    return list[0] || '';
  };

  const handleSetPOWidthForGroup = (artName, fabricQuality, role, targetWidth) => {
    const cleanWidth = targetWidth === '—' ? '' : targetWidth;
    const k = `${artName}___${fabricQuality || ''}___${role || ''}`;
    const existing = groupPoWidths[k];
    const curList = Array.isArray(existing)
      ? existing.filter(w => w && w !== '—')
      : (typeof existing === 'string' && existing && existing !== '—' ? [existing] : []);

    const nextPoList = cleanWidth
      ? (curList.includes(cleanWidth)
        ? curList.filter(w => w !== cleanWidth)
        : [...curList, cleanWidth])
      : [];
    const nextPoWidth = nextPoList[0] || '';

    const nextGroupPoWidths = {
      ...groupPoWidths,
      [k]: nextPoList
    };
    setGroupPoWidths(nextGroupPoWidths);

    let nextGroupSelectedWidths = groupSelectedWidths;
    if (cleanWidth) {
      const cur = groupSelectedWidths[k] || [];
      if (!cur.includes(cleanWidth)) {
        nextGroupSelectedWidths = { ...groupSelectedWidths, [k]: [...cur, cleanWidth] };
        setGroupSelectedWidths(nextGroupSelectedWidths);
      }
    }

    const rateKey = `${artName}___${fabricQuality || ''}___${role || ''}___${nextPoWidth}`;
    const storedRate = widthDyedRates[rateKey];

    const nextRows = consumptionRows.map(r => {
      const matchArt = r.articleName === artName;
      const matchFab = !fabricQuality || r.fabricQuality === fabricQuality;
      const matchRole = !role || !r.role || r.role.toLowerCase() === role.toLowerCase();
      if (matchArt && matchFab && matchRole) {
        const nextDyed = (storedRate !== undefined && storedRate !== null && storedRate !== '')
          ? (parseFloat(storedRate) || 0)
          : (parseFloat(r.dyedRate) || 0);
        return {
          ...r,
          width: nextPoWidth,
          poWidth: nextPoWidth,
          selectedWidth: nextPoWidth,
          dyedRate: nextDyed,
          _userSelectedWidth: Boolean(nextPoWidth)
        };
      }
      return r;
    });
    setConsumptionRows(nextRows);

    // Persist PO width selection immediately so Process PO sees it without requiring another Save click
    if (order?.id) {
      try {
        const saved = getStoredData('erp_sales_orders_v1', []);
        if (Array.isArray(saved) && saved.some(o => o.id === order.id)) {
          const updatedList = saved.map(o =>
            o.id === order.id
              ? {
                ...o,
                groupPoWidths: nextGroupPoWidths,
                groupSelectedWidths: nextGroupSelectedWidths,
                fabricConsumptions: nextRows
              }
              : o
          );
          setStoredData('erp_sales_orders_v1', updatedList);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('storage'));
          }
        }
      } catch (e) { }
    }
  };

  const handleToggleGroupWidth = (artName, fabricQuality, role, targetWidth, options) => {
    const cleanWidth = targetWidth === '—' ? '' : targetWidth;
    const k = `${artName}___${fabricQuality || ''}___${role || ''}`;

    let currentList = [];
    if (groupSelectedWidths[k] && Array.isArray(groupSelectedWidths[k])) {
      currentList = [...groupSelectedWidths[k]];
    } else {
      const matchRow = consumptionRows.find(r =>
        r.articleName === artName &&
        (!fabricQuality || r.fabricQuality === fabricQuality) &&
        (!role || !r.role || r.role.toLowerCase() === role.toLowerCase())
      );
      if (matchRow && matchRow.width && matchRow.width !== '—') {
        currentList = [matchRow.width];
      }
    }

    let nextList;
    if (!cleanWidth) {
      nextList = [];
    } else if (currentList.includes(cleanWidth)) {
      nextList = currentList.filter(x => x !== cleanWidth);
    } else {
      nextList = [...currentList, cleanWidth];
    }

    // 1. Update groupSelectedWidths
    setGroupSelectedWidths(prev => ({
      ...prev,
      [k]: nextList
    }));

    // 1.5 Clear stored DYED rates for any removed widths so re-selecting a width later starts fresh at 0
    const removedWidths = currentList.filter(x => !nextList.includes(x));
    if (removedWidths.length > 0) {
      setWidthDyedRates(prev => {
        const nextRates = { ...prev };
        removedWidths.forEach(rw => {
          const rk = `${artName}___${fabricQuality || ''}___${role || ''}___${rw}`;
          delete nextRates[rk];
        });
        return nextRates;
      });
    }

    // 2. Never auto-select a PO width when adding widths; only clear if an already-selected PO width was removed
    const rawCurPO = groupPoWidths[k];
    const curPOList = Array.isArray(rawCurPO)
      ? rawCurPO.filter(w => w && w !== '—')
      : (typeof rawCurPO === 'string' && rawCurPO && rawCurPO !== '—' ? [rawCurPO] : []);
    const filteredPOList = curPOList.filter(w => nextList.includes(w));
    const newPO = filteredPOList[0] || '';
    if (filteredPOList.length !== curPOList.length) {
      setGroupPoWidths(prev => ({
        ...prev,
        [k]: filteredPOList
      }));
    }

    const rateKey = `${artName}___${fabricQuality || ''}___${role || ''}___${newPO}`;
    const storedRate = (removedWidths.includes(newPO) || !newPO) ? undefined : widthDyedRates[rateKey];

    // 3. Update consumptionRows
    setConsumptionRows(prevRows => prevRows.map(r => {
      const matchArt = r.articleName === artName;
      const matchFab = !fabricQuality || r.fabricQuality === fabricQuality;
      const matchRole = !role || !r.role || r.role.toLowerCase() === role.toLowerCase();
      if (matchArt && matchFab && matchRole) {
        const nextDyed = nextList.length === 0
          ? 0
          : (storedRate !== undefined && storedRate !== null && storedRate !== '')
            ? (parseFloat(storedRate) || 0)
            : (newPO ? (parseFloat(r.dyedRate) || 0) : 0);
        return {
          ...r,
          width: newPO,
          poWidth: newPO,
          selectedWidth: newPO,
          selectedWidths: nextList,
          dyedRate: nextDyed,
          _userSelectedWidth: Boolean(newPO)
        };
      }
      return r;
    }));
  };

  const handleSelectWidthForGroup = (artName, newWidth, fabricQuality, role) => {
    handleSetPOWidthForGroup(artName, fabricQuality, role, newWidth);
  };

  const handleUpdateWidthDyedRate = (artName, fabricQuality, role, width, val) => {
    const rateKey = `${artName}___${fabricQuality || ''}___${role || ''}___${width}`;
    // Store val directly in widthDyedRates so user can type decimals without reset
    setWidthDyedRates(prev => ({ ...prev, [rateKey]: val }));

    const num = val === '' ? 0 : (parseFloat(val) || 0);
    setConsumptionRows(prev => prev.map(r => {
      const matchArt = r.articleName === artName;
      const matchFab = !fabricQuality || r.fabricQuality === fabricQuality;
      const matchRole = !role || !r.role || r.role.toLowerCase() === role.toLowerCase();
      if (matchArt && matchFab && matchRole) {
        const currentActiveWidth = r.width || width;
        if (currentActiveWidth === width) {
          return { ...r, width: width, dyedRate: num, _userEditedDyed: true };
        }
      }
      return r;
    }));
  };

  const handleUpdateArticleWidth = (artName, newWidth, fabricQuality, role) => {
    handleSelectWidthForGroup(artName, newWidth, fabricQuality, role);
  };

  // Sourced directly from Fabric Master (Section 3.2 & Order Consumption)
  const getFabricMasterWidths = (fabricQuality, currentWidth) => {
    let allFabrics = masterFabricsList;
    if (!allFabrics || allFabrics.length === 0) {
      try {
        const stored = getStoredData('raindrop_fabrics_v1', null);
        if (Array.isArray(stored)) allFabrics = stored;
      } catch (e) { }
    }
    if (!allFabrics || allFabrics.length === 0) {
      allFabrics = procurementFabrics || [];
    }

    const fqClean = String(fabricQuality || '').toLowerCase().trim();

    // 1. Direct or fuzzy match with Fabric Master
    let matched = allFabrics.find(f => {
      const q = String(f.qualityName || f.quality_name || f.quality || f.name || '').toLowerCase().trim();
      const id = String(f.id || '').toLowerCase().trim();
      return q === fqClean || id === fqClean;
    });

    if (!matched && fqClean) {
      matched = allFabrics.find(f => {
        const q = String(f.qualityName || f.quality_name || f.quality || f.name || '').toLowerCase().trim();
        if (!q) return false;
        return fqClean.includes(q) || q.includes(fqClean);
      });
    }

    if (!matched && fqClean) {
      const keywords = ['mulmul', 'rayon', 'liva', 'cambric', 'cambryc', 'cotton', 'georgette', 'silk', 'modal', 'chanderi'];
      const foundKeyword = keywords.find(k => fqClean.includes(k));
      if (foundKeyword) {
        matched = allFabrics.find(f => {
          const q = String(f.qualityName || f.quality_name || f.quality || f.name || '').toLowerCase();
          return q.includes(foundKeyword);
        });
      }
    }

    let resultWidths = [];
    if (matched) {
      let rawWidths = matched.widths;
      if (typeof rawWidths === 'string') {
        try {
          rawWidths = JSON.parse(rawWidths);
        } catch (e) {
          rawWidths = rawWidths.split(',').map(s => s.trim());
        }
      }
      if (Array.isArray(rawWidths) && rawWidths.length > 0) {
        resultWidths = rawWidths.map(w => {
          const clean = String(w).replace(/&quot;/g, '').replace(/"/g, '').trim();
          return clean ? `${clean}"` : '';
        }).filter(Boolean);
      }
    }

    if (resultWidths.length === 0 && fqClean) {
      const matchNum = fqClean.match(/(\d{2,3})\s*(?:["”]|inch)?/);
      if (matchNum && Number(matchNum[1]) >= 30 && Number(matchNum[1]) <= 120) {
        resultWidths = [`${matchNum[1]}"`];
      }
    }

    if (resultWidths.length === 0) {
      resultWidths = ['44"', '58"'];
    }

    const cleanCurrent = currentWidth && currentWidth !== '—'
      ? (String(currentWidth).includes('"') ? String(currentWidth) : `${currentWidth}"`)
      : null;
    if (cleanCurrent && !resultWidths.includes(cleanCurrent)) {
      resultWidths.push(cleanCurrent);
    }

    return Array.from(new Set(resultWidths));
  };

  const handleUpdateArticleDyedRate = (artName, val, fabricQuality, role) => {
    const num = val === '' ? '' : (parseFloat(val) || 0);
    setConsumptionRows(prev => prev.map(r => {
      const matchArt = r.articleName === artName;
      const matchFab = !fabricQuality || r.fabricQuality === fabricQuality;
      const matchRole = !role || !r.role || r.role.toLowerCase() === role.toLowerCase();
      if (matchArt && matchFab && matchRole) {
        const k = `${artName}___${fabricQuality || ''}___${role || ''}___${r.width || ''}`;
        setWidthDyedRates(p => ({ ...p, [k]: num }));
        return { ...r, dyedRate: num, _userEditedDyed: true };
      }
      return r;
    }));
  };

  const handleUpdateRowPcs = (rowKey, val) => {
    const num = val === '' ? '' : (parseInt(val, 10) || 0);
    setConsumptionRows(prev => prev.map(r => {
      if (r.key === rowKey) {
        return { ...r, pcs: num, _userEditedPcs: true };
      }
      return r;
    }));
  };

  const handleUpdateSummaryDyedRate = (fabricName, width, val) => {
    const num = val === '' ? '' : (parseFloat(val) || 0);
    setConsumptionRows(prev => prev.map(r => {
      const matchFab = (r.fabricQuality || '').toLowerCase() === (fabricName || '').toLowerCase();
      const matchWidth = (r.width || '') === (width || '') || (!r.width && !width);
      if (matchFab && matchWidth) {
        return { ...r, dyedRate: num, _userEditedDyed: true };
      }
      return r;
    }));
  };

  const [showRateCalculation, setShowRateCalculation] = useState(false);
  const [customMarketRates, setCustomMarketRates] = useState(() => (
    order?.customMarketRates && typeof order.customMarketRates === 'object' ? { ...order.customMarketRates } : {}
  ));

  useEffect(() => {
    if (detailInitialMountRef.current) {
      detailInitialMountRef.current = false;
      return;
    }
    setHasDetailUnsavedChanges(true);
  }, [consumptionRows, addedAccessories, widthDyedRates, customMarketRates, groupSelectedWidths, groupPoWidths]);

  useEffect(() => {
    if (!hasDetailUnsavedChanges) return;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasDetailUnsavedChanges]);

  // Group consumption rows hierarchically by Article -> Fabric Quality/Role -> Color rows
  const articleSections = useMemo(() => {
    const articleMap = new Map();

    // Preserve order of articles from order.articles
    const orderArticles = Array.isArray(order?.articles) ? order.articles : [];
    orderArticles.forEach((art, aIdx) => {
      const aName = art.name || (aIdx === 0 ? 'Kurta' : aIdx === 1 ? 'Pant' : 'Dupatta');
      if (!articleMap.has(aName)) {
        articleMap.set(aName, {
          articleName: aName,
          articleCode: (art.code || aName).toUpperCase(),
          articleIndex: aIdx,
          icon: art.icon || art.emoji || (aName.toLowerCase().includes('kurta') ? '👘' : aName.toLowerCase().includes('pant') ? '👖' : aName.toLowerCase().includes('dupatta') ? '🎀' : '👕'),
          fabricMap: new Map()
        });
      }
    });

    consumptionRows.forEach((row, rIdx) => {
      const artName = row.articleName || 'Article';
      if (!articleMap.has(artName)) {
        articleMap.set(artName, {
          articleName: artName,
          articleCode: (row.articleCode || artName).toUpperCase(),
          articleIndex: row.articleIndex !== undefined ? row.articleIndex : articleMap.size,
          icon: row.articleIcon || (artName.toLowerCase().includes('kurta') ? '👘' : artName.toLowerCase().includes('pant') ? '👖' : artName.toLowerCase().includes('dupatta') ? '🎀' : '👕'),
          fabricMap: new Map()
        });
      }

      const artEntry = articleMap.get(artName);
      const fabQuality = row.fabricQuality || '';
      const role = row.role || '';
      const fabKey = `${fabQuality}___${role}`;

      if (!artEntry.fabricMap.has(fabKey)) {
        const groupKey = `${artName}___${fabQuality}___${role}`;
        const sourcingKey = `${artName}_${fabQuality}`;
        const sourcingMode = (
          articleSourcing[artName] ||
          articleSourcing[groupKey] ||
          articleSourcing[sourcingKey] ||
          row.source ||
          'Greige'
        ).toLowerCase().includes('dyed') ? 'Dyed' : 'Greige';

        const masterShrink = getFabricMasterShrinkage(fabQuality);

        artEntry.fabricMap.set(fabKey, {
          key: groupKey,
          articleName: artName,
          fabricQuality: fabQuality,
          role: role,
          width: row.width || '',
          sourcing: sourcingMode,
          shrinkPct: masterShrink,
          dyedRate: row.dyedRate,
          rows: []
        });
      }

      artEntry.fabricMap.get(fabKey).rows.push({ ...row, originalIndex: rIdx });
    });

    const sections = [];
    articleMap.forEach(artEntry => {
      const fabricGroups = Array.from(artEntry.fabricMap.values()).filter(fg => fg.rows.length > 0);
      const totalArticlePcs = fabricGroups.reduce((sum, fg) => {
        return sum + fg.rows.reduce((rSum, r) => rSum + (parseInt(r.pcs, 10) || 0), 0);
      }, 0);

      const totalRows = fabricGroups.reduce((sum, fg) => sum + fg.rows.length, 0);

      if (totalRows > 0 && totalArticlePcs > 0) {
        const artSourcing = (
          articleSourcing[artEntry.articleName] ||
          (fabricGroups[0] && fabricGroups[0].sourcing) ||
          'Greige'
        );

        sections.push({
          ...artEntry,
          sourcing: artSourcing,
          totalRows: totalRows,
          fabricGroups: fabricGroups
        });
      }
    });

    return sections;
  }, [consumptionRows, articleSourcing, masterFabricsList, order]);

  // Determines if Shrink % column should be visible (hidden when all articles/fabrics are Dyed, visible when any article/fabric is Greige)
  const showShrinkColumn = useMemo(() => {
    if (articleSections && articleSections.length > 0) {
      return articleSections.some(sec => {
        if (sec.sourcing !== 'Dyed') return true;
        return (sec.fabricGroups || []).some(fg => fg.sourcing !== 'Dyed');
      });
    }
    return consumptionRows.some(r => !(r.source || '').toLowerCase().includes('dyed'));
  }, [articleSections, consumptionRows]);

  // Group subtotals for bottom summary rows matching Image 4
  const fabricSummaryRows = useMemo(() => {
    const map = new Map();
    consumptionRows.forEach(r => {
      const pcs = parseInt(r.pcs, 10) || 0;
      if (pcs <= 0) return; // Exclude 0 pcs rows from summary totals
      const fabName = r.fabricQuality || 'Fabric';
      const width = r.width && r.width !== '—' ? r.width : '';
      const key = `${fabName}_${width}`;
      const groupKey = `${r.articleName}___${r.fabricQuality}___${r.role}`;
      const sourcingKey = `${r.articleName}_${r.fabricQuality}`;
      const artSourcing = (articleSourcing[groupKey] || articleSourcing[sourcingKey] || r.source || 'Greige').toLowerCase();
      const isDyed = artSourcing.includes('dyed');
      const masterShrink = getFabricMasterShrinkage(fabName);
      const shrink = isDyed ? 0 : masterShrink;
      const rateKey = `${r.articleName}___${r.fabricQuality || ''}___${r.role || ''}___${width}`;
      const storedRate = widthDyedRates[rateKey];
      const dyed = (storedRate !== undefined && storedRate !== null && storedRate !== '')
        ? (parseFloat(storedRate) || 0)
        : (parseFloat(r.dyedRate) || 0);
      const greigePerPc = dyed > 0 ? (isDyed ? dyed : dyed * (1 + shrink / 100)) : 0;
      const totalDyed = dyed > 0 ? dyed * pcs : 0;
      const totalGreige = greigePerPc > 0 ? greigePerPc * pcs : 0;

      if (!map.has(key)) {
        map.set(key, {
          fabricName: fabName,
          width: width,
          shrinkPct: shrink,
          pcs: 0,
          totalDyed: 0,
          totalGreige: 0,
          dyedRates: [],
          hasValues: false
        });
      }
      const cur = map.get(key);
      cur.pcs += pcs;
      cur.totalDyed += totalDyed;
      cur.totalGreige += totalGreige;
      if (dyed > 0) {
        cur.dyedRates.push(dyed);
        cur.hasValues = true;
      }
    });
    return Array.from(map.values()).map(cur => {
      const avgDyed = cur.dyedRates.length > 0 ? cur.dyedRates[0] : '';
      const numDyed = parseFloat(avgDyed) || 0;
      const avgGreige = numDyed > 0 ? (cur.shrinkPct ? numDyed * (1 + cur.shrinkPct / 100) : numDyed) : 0;
      return {
        ...cur,
        avgDyed,
        avgGreige
      };
    });
  }, [consumptionRows, articleSourcing, masterFabricsList, widthDyedRates]);

  // Section 8 Rate Calculations & Intelligent Recommendation Engine (Calculates across ALL available widths, separated by Article and Fabric)
  const rateCalculations = useMemo(() => {
    // Group consumption rows by Article AND Fabric Quality (e.g. Kurta - Grey, Pant - Cotton 100*100, Dupatta - Grey)
    const groups = new Map();

    consumptionRows.forEach((r, rIdx) => {
      const pcs = parseInt(r.pcs, 10) || 0;
      if (pcs <= 0) return; // Exclude 0 pcs rows
      const artName = r.articleName || 'Article';
      const fabName = r.fabricQuality || 'Fabric';
      const role = r.role || '';
      const groupKey = `${artName}___${fabName}___${role}`;

      if (!groups.has(groupKey)) {
        const sourcingKey = `${artName}_${fabName}`;
        const artSourcing = (
          articleSourcing[artName] ||
          articleSourcing[groupKey] ||
          articleSourcing[sourcingKey] ||
          r.source ||
          'Greige'
        ).toLowerCase().includes('dyed') ? 'Dyed' : 'Greige';

        const isBottom = /pant|plazo|palazzo|pajama|salwar|bottom|trouser/i.test(artName);
        const isDupatta = /dupatta|chunri|scarf|stole/i.test(artName);
        const artIcon = r.articleIcon || (isBottom ? '👖' : isDupatta ? '🎀' : '👘');

        groups.set(groupKey, {
          groupKey,
          articleName: artName,
          articleIcon: artIcon,
          articleIndex: r.articleIndex !== undefined ? r.articleIndex : rIdx,
          fabricName: fabName,
          role: role,
          sourcing: artSourcing,
          isDyed: artSourcing === 'Dyed',
          selectedWidth: r.width && r.width !== '—' ? r.width : '44"',
          rows: []
        });
      }

      groups.get(groupKey).rows.push(r);
    });

    const results = [];

    // Sort groups to match order of articles
    const sortedGroups = Array.from(groups.values()).sort((a, b) => a.articleIndex - b.articleIndex);

    sortedGroups.forEach((grp) => {
      const pcs = grp.rows.reduce((sum, r) => sum + (parseInt(r.pcs, 10) || 0), 0);
      const currentSelectedWidth = grp.selectedWidth || '44"';
      const currentWidthInches = parseFloat(String(currentSelectedWidth).replace(/"/g, '')) || 44;

      // Calculate base metres for this article and fabric for the selected width
      let currentBaseMetres = 0;
      grp.rows.forEach(r => {
        const rPcs = parseInt(r.pcs, 10) || 0;
        const rateKey = `${r.articleName}___${r.fabricQuality || ''}___${r.role || ''}___${currentSelectedWidth}`;
        const storedRate = widthDyedRates[rateKey];
        const dyed = (storedRate !== undefined && storedRate !== null && storedRate !== '')
          ? (parseFloat(storedRate) || 0)
          : (parseFloat(r.dyedRate) || 0);
        const shrink = grp.isDyed ? 0 : getFabricMasterShrinkage(grp.fabricName);
        const greigePerPc = grp.isDyed ? dyed : (dyed > 0 ? dyed * (1 + shrink / 100) : 0);
        currentBaseMetres += ((grp.isDyed ? dyed : greigePerPc) * rPcs);
      });

      // Fetch ALL available widths for this fabric quality from Fabric Master
      const allWidths = getFabricMasterWidths(grp.fabricName, currentSelectedWidth);

      // Ensure widths configured by user in groupSelectedWidths are included
      const userSelected = groupSelectedWidths[grp.groupKey];
      if (Array.isArray(userSelected)) {
        userSelected.forEach(uw => {
          if (uw && !allWidths.includes(uw)) {
            allWidths.push(uw);
          }
        });
      }

      allWidths.forEach(w => {
        const isSelected = w === currentSelectedWidth;
        const targetWidthInches = parseFloat(String(w).replace(/"/g, '')) || 44;

        // Check if user has entered specific consumption rate for this width 'w' across matching rows:
        let hasCustomWidthRate = false;
        let calculatedMetresForWidth = 0;
        const isUserConfiguredWidth = Array.isArray(userSelected) && userSelected.includes(w);

        if (isUserConfiguredWidth) {
          grp.rows.forEach(r => {
            const rateKey = `${r.articleName}___${r.fabricQuality || ''}___${r.role || ''}___${w}`;
            const storedRate = widthDyedRates[rateKey];
            const wVal = (storedRate !== undefined && storedRate !== null && storedRate !== '')
              ? parseFloat(storedRate)
              : ((r.width === w && r.dyedRate) ? parseFloat(r.dyedRate) : 0);

            if (!isNaN(wVal) && wVal > 0) {
              hasCustomWidthRate = true;
              const rPcs = parseInt(r.pcs, 10) || 0;
              const shrink = grp.isDyed ? 0 : getFabricMasterShrinkage(grp.fabricName);
              const greigePerPc = grp.isDyed ? wVal : (wVal * (1 + shrink / 100));
              calculatedMetresForWidth += ((grp.isDyed ? wVal : greigePerPc) * rPcs);
            }
          });
        }

        let totalMetres = 0;
        if (currentBaseMetres > 0) {
          if (hasCustomWidthRate && calculatedMetresForWidth > 0) {
            totalMetres = calculatedMetresForWidth;
          } else if (isSelected) {
            totalMetres = currentBaseMetres;
          } else if (targetWidthInches > 0 && currentWidthInches > 0) {
            totalMetres = currentBaseMetres * (currentWidthInches / targetWidthInches);
          }
        }

        const rateKey = `${grp.articleName}_${grp.fabricName}_${w}`;
        const fallbackFabricRateKey = `${grp.fabricName}_${w}`;
        const userTypedRate = customMarketRates[rateKey] ?? customMarketRates[fallbackFabricRateKey];
        const hasCustomRate = userTypedRate !== undefined && userTypedRate !== '' && !isNaN(parseFloat(userTypedRate));
        const effectiveRate = hasCustomRate ? (parseFloat(userTypedRate) || 0) : 0;

        const totalCost = effectiveRate > 0 ? (totalMetres * effectiveRate) : 0;
        const costPerGarment = (pcs > 0 && totalCost > 0) ? (totalCost / pcs) : 0;

        results.push({
          articleName: grp.articleName,
          articleIcon: grp.articleIcon,
          fabricName: grp.fabricName,
          role: grp.role,
          width: w,
          isSelected,
          isDyed: grp.isDyed,
          rateKey,
          ratePerMetre: effectiveRate,
          totalMetres,
          totalCost,
          costPerGarment,
          pcs
        });
      });
    });

    return results;
  }, [consumptionRows, articleSourcing, masterFabricsList, customMarketRates, widthDyedRates, groupSelectedWidths]);

  const rateTotals = useMemo(() => {
    // Totals for the currently SELECTED widths in the order
    const selectedRows = rateCalculations.filter(r => r.isSelected);
    const activeRows = selectedRows.length > 0 ? selectedRows : rateCalculations;

    const totalCost = activeRows.reduce((sum, r) => sum + r.totalCost, 0);
    const totalMetres = activeRows.reduce((sum, r) => sum + r.totalMetres, 0);
    const totalPcs = activeRows.reduce((sum, r) => sum + r.pcs, 0);

    const hasMultipleWidths = rateCalculations.length > activeRows.length;
    let rec = "Greige sourcing path with in-house processing saves ~8.4% margin across standard widths. Optimal marker efficiency achieved with minimal cut wastage.";

    if (hasMultipleWidths) {
      rec = "All available widths calculated: Wider widths (e.g. 58\") provide ~12-18% marker nesting efficiency over narrower widths (44\"), reducing total cut metres and lowering overall fabric cost per garment.";
    }

    return { totalCost, totalMetres, totalPcs, recommendation: rec };
  }, [rateCalculations]);

  const handleConfirmOrder = () => {
    setConfirmed(true);
    const updatedOrder = {
      ...order,
      status: 'Confirmed',
      stage: 'Confirmed',
      hasProceededToNextStep: true,
      isSummarySaved: true
    };
    const saved = getStoredData('erp_sales_orders_v1', []);
    const updated = [updatedOrder, ...saved.filter(o => o.id !== updatedOrder.id)];
    setStoredData('erp_sales_orders_v1', updated);

    // Dispatch real-time synchronization events
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('erp_sales_order_updated', { detail: updatedOrder }));
    }

    if (onTriggerProcurement) {
      onTriggerProcurement('Confirm Order', updatedOrder);
    }
    if (onUpdateOrder) {
      onUpdateOrder(updatedOrder);
    }

    setToastMessage(`Order #${order.id} confirmed successfully!`);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isImg = file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|svg)$/i.test(file.name);

    const onFileReady = (url) => {
      const newP = {
        id: Date.now(),
        type: photoType || 'Reference',
        caption: photoCaption.trim() || file.name,
        fileName: file.name,
        url: url || '',
        isImage: isImg,
        date: new Date().toLocaleDateString('en-GB')
      };
      setPhotos(prev => {
        const updated = [newP, ...prev];
        if (onUpdateOrder && order) {
          onUpdateOrder({ ...order, photos: updated });
        }
        return updated;
      });
      setPhotoCaption('');
      setPhotoFileName('');
      e.target.value = '';
      setToastMessage('Photo / File added successfully!');
      setShowToast(true);
      setTimeout(() => setShowToast(false), 2500);
    };

    if (isImg) {
      const reader = new FileReader();
      reader.onload = (loadEvt) => {
        onFileReady(loadEvt.target.result);
      };
      reader.readAsDataURL(file);
    } else {
      onFileReady('');
    }
  };

  const handleRemovePhoto = (photoId) => {
    setPhotos(prev => {
      const updated = prev.filter(p => p.id !== photoId);
      if (onUpdateOrder && order) {
        onUpdateOrder({ ...order, photos: updated });
      }
      return updated;
    });
    setToastMessage('Photo removed successfully');
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2000);
  };

  const handleUploadPhoto = (e) => {
    if (e && e.preventDefault) e.preventDefault();
  };

  // Group subtotals per fabric quality + width (Demo 5 specification)
  const fabricGroups = useMemo(() => {
    const map = {};
    consumptionRows.forEach(row => {
      const widthStr = row.width || '44"';
      const gk = `${row.fabricQuality} (${widthStr})`;
      if (!map[gk]) {
        map[gk] = { pcs: 0, dyed: 0, greige: 0, orderQty: 0 };
      }
      const isGreige = (row.source || 'Greige Fabric').toLowerCase().includes('greige');
      const rawShrink = (row.shrinkPct !== undefined && row.shrinkPct !== null && row.shrinkPct !== '') ? String(row.shrinkPct).replace('%', '').trim() : '';
      const shrinkVal = (!isNaN(parseFloat(rawShrink)) && isFinite(parseFloat(rawShrink))) ? parseFloat(rawShrink) : 0;
      const shrinkPct = isGreige ? shrinkVal : 0;
      const rawBuffer = (row.bufferPct !== undefined && row.bufferPct !== null && row.bufferPct !== '') ? String(row.bufferPct).replace('%', '').trim() : '';
      const bufferPct = (!isNaN(parseFloat(rawBuffer)) && isFinite(parseFloat(rawBuffer))) ? parseFloat(rawBuffer) : 10;
      const dyed = parseFloat(row.dyedRate) || 0;
      const hasDyed = dyed > 0;
      const greigePerPc = hasDyed ? (isGreige ? dyed * (1 + shrinkPct / 100) : dyed) : 0;
      const totalDyed = hasDyed ? dyed * row.pcs : 0;
      const totalGreige = greigePerPc * row.pcs;
      const orderQty = totalGreige * (1 + bufferPct / 100);

      map[gk].pcs += row.pcs;
      map[gk].dyed += totalDyed;
      map[gk].greige += totalGreige;
      map[gk].orderQty += orderQty;
    });
    return map;
  }, [consumptionRows]);

  const handleDeleteConsumptionRow = (rowKey, origIndex) => {
    setConsumptionRows(prev => {
      const updated = prev.filter((r, idx) => r.key !== rowKey && idx !== origIndex);
      try {
        const saved = getStoredData('erp_sales_orders_v1', []);
        const updatedOrder = { ...order, fabricConsumptions: updated };
        const newOrders = [updatedOrder, ...saved.filter(o => o.id !== updatedOrder.id)];
        setStoredData('erp_sales_orders_v1', newOrders);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('storage'));
          window.dispatchEvent(new CustomEvent('erp_sales_order_updated', { detail: updatedOrder }));
        }
      } catch (e) { }
      return updated;
    });
  };

  const handleUpdateRowColor = (rowKey, origIndex, newColorName) => {
    setConsumptionRows(prev => {
      const updated = prev.map((r, idx) => {
        if (r.key !== rowKey && idx !== origIndex) return r;
        const newPcs = getCustomerPcs(r.articleName, newColorName);
        return {
          ...r,
          colorName: newColorName,
          pcs: newPcs
        };
      });
      try {
        const saved = getStoredData('erp_sales_orders_v1', []);
        const updatedOrder = { ...order, fabricConsumptions: updated };
        const newOrders = [updatedOrder, ...saved.filter(o => o.id !== updatedOrder.id)];
        setStoredData('erp_sales_orders_v1', newOrders);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('storage'));
          window.dispatchEvent(new CustomEvent('erp_sales_order_updated', { detail: updatedOrder }));
        }
      } catch (e) { }
      return updated;
    });
  };

  const toggleRowLock = (rIdx) => {
    setConsumptionRows(prev => {
      const updated = [...prev];
      updated[rIdx] = { ...updated[rIdx], locked: !updated[rIdx].locked };
      return updated;
    });
  };

  const handleRowOrderFabric = (row, orderQty) => {
    if (!orderQty || orderQty <= 0) {
      setToastMessage('Enter a Dyed (m/pc) value for this row first, so there is a quantity to order');
      setShowToast(true);
      setTimeout(() => setShowToast(false), 3000);
      return;
    }
    handleSaveConsumption();
    if (onTriggerProcurement) {
      onTriggerProcurement('Create PO', {
        ...order,
        targetFabric: row.fabricQuality,
        targetWidth: row.width,
        targetColor: row.colorName,
        targetOrderQty: orderQty
      });
    } else {
      setToastMessage(`Purchase order queued for ${orderQty.toFixed(1)}m of ${row.fabricQuality} (${row.width})`);
      setShowToast(true);
      setTimeout(() => setShowToast(false), 3000);
    }
  };

  const handleNavigateToCuttingPO = () => {
    if (!onNavigateToProcurement) return;
    const sizeQuantities = {};
    const allColors = [];
    let totalPcs = 0;

    const articlesArr = order?.articles || [];
    (customerList || []).forEach((cust) => {
      Object.entries(cust?.sizeConfigs || {}).forEach(([cfgKey, cfg]) => {
        if (!cfg) return;
        const matchedArt = articlesArr.find((a) => a.id && cfgKey.startsWith(`${a.id}_`));
        const colName = matchedArt?.id
          ? cfgKey.slice(matchedArt.id.length + 1)
          : (cfgKey.split('_').slice(1).join('_') || '');
        if (colName && colName !== '—' && !allColors.includes(colName)) {
          allColors.push(colName);
        }

        const scList = Array.isArray(cfg.seriesConfigs) ? cfg.seriesConfigs : [cfg];
        scList.forEach((sc) => {
          if (!sc) return;
          const selSizes = Array.isArray(sc.selectedSizes) && sc.selectedSizes.length > 0
            ? sc.selectedSizes
            : Object.keys(sc.sizeQtys || {});
          selSizes.forEach((sz) => {
            const num = parseInt(sc.sizeQtys?.[sz], 10) || 0;
            if (sz) {
              sizeQuantities[sz] = (sizeQuantities[sz] || 0) + num;
              totalPcs += num;
            }
          });
        });
      });
    });

    const articlesObj = {};
    const articleNames = [];
    (articleSetupList || order?.articles || []).forEach((a) => {
      const aName = a.articleName || a.name;
      if (!aName) return;
      if (!articleNames.includes(aName)) articleNames.push(aName);
      articlesObj[aName] = {
        avgLength: Number(a.avgLength || a.avg_garment_length || a.length || 0) || 0
      };
    });

    let totalMeters = 0;
    let firstWidth = '';
    (consumptionRows || []).forEach((r) => {
      const m = Number(r.totalDyed || r.totalFabricMeters || r.totalGreige || 0);
      if (m > 0) totalMeters += m;
      if (!firstWidth && r.width) firstWidth = String(r.width).replace(/"/g, '');
    });

    const prefill = {
      orderId: order?.id || '',
      styleName: order?.styleName || '',
      selectedColor: allColors[0] || '',
      allColors,
      selectedArticles: articleNames,
      articlesObj,
      sizeQuantities,
      totalGarments: totalPcs || Number(order?.totalGarments || 0),
      totalMeters: Number(totalMeters.toFixed(2)),
      width: firstWidth
    };

    try {
      sessionStorage.setItem('erp_cutting_prefill_v1', JSON.stringify(prefill));
    } catch (e) { }
    onNavigateToProcurement('/cutting-orders', prefill);
  };

  const renderCustomerWiseSummaryCard = (extraClassName = '') => (
    <div className={`card border-0 shadow-sm rounded-4 overflow-hidden bg-white ${extraClassName}`}>
      <div className="card-header bg-white py-3 px-4 border-bottom d-flex justify-content-between align-items-center">
        <h6 className="fw-bold text-dark mb-0">
          <i className="ti ti-users text-primary me-2"></i>Customer-Wise Summary ({customerList.length})
        </h6>
      </div>
      <div className="table-responsive">
        <table className="table table-hover align-middle mb-0" style={{ fontSize: '13px' }}>
          <thead className="bg-light">
            <tr>
              <th className="py-2.5 px-3 text-muted small fw-bold">#</th>
              <th className="py-2.5 px-3 text-muted small fw-bold">CUSTOMER NAME</th>
              <th className="py-2.5 px-3 text-muted small fw-bold">ARTICLE</th>
              <th className="py-2.5 px-3 text-muted small fw-bold">COLOR</th>
              <th className="py-2.5 px-3 text-muted small fw-bold">SIZE SERIES &amp; SIZES</th>
              <th className="py-2.5 px-3 text-muted small fw-bold text-end">TOTAL PCS</th>
            </tr>
          </thead>
          <tbody>
            {(() => {
              const extractCustomerBreakdown = (cust) => {
                const entries = [];
                const articlesArr = order?.articles || [];
                Object.entries(cust?.sizeConfigs || {}).forEach(([cfgKey, cfg]) => {
                  if (!cfg) return;
                  const matchedArt = articlesArr.find((a) => a.id && cfgKey.startsWith(`${a.id}_`));
                  const artName = matchedArt?.name || cfgKey.split('_')[0] || '—';
                  const colName = matchedArt?.id
                    ? cfgKey.slice(matchedArt.id.length + 1)
                    : (cfgKey.split('_').slice(1).join('_') || '—');

                  const scList = Array.isArray(cfg.seriesConfigs) ? cfg.seriesConfigs : [cfg];
                  const seriesItems = [];
                  let rowPcs = 0;

                  scList.forEach((sc) => {
                    if (!sc) return;
                    const sName = sc.seriesName || sc.name || order?.sizeSeriesName || '';
                    const selSizes = Array.isArray(sc.selectedSizes) && sc.selectedSizes.length > 0
                      ? sc.selectedSizes
                      : Object.keys(sc.sizeQtys || {});
                    const sizePairs = [];
                    selSizes.forEach((sz) => {
                      const q = parseInt(sc.sizeQtys?.[sz], 10) || 0;
                      if (sz && (q > 0 || selSizes.includes(sz))) {
                        sizePairs.push({ sz, q });
                        rowPcs += q;
                      }
                    });
                    if (sizePairs.length > 0 || sName) {
                      seriesItems.push({ seriesName: sName, sizePairs });
                    }
                  });

                  if (rowPcs > 0 || seriesItems.length > 0) {
                    entries.push({
                      key: cfgKey,
                      artName,
                      colName,
                      seriesItems,
                      pcs: rowPcs
                    });
                  }
                });
                return entries;
              };

              let grandCustPcs = 0;
              const rowsJsx = [];

              customerList.forEach((cust, ci) => {
                const cName = autoCapitalizeWords(cust.name || cust.customerName || `Customer ${ci + 1}`);
                const breakdown = extractCustomerBreakdown(cust);

                if (breakdown.length === 0) {
                  const assignedIds = cust.assignedArticleIds || [];
                  const artNames = assignedIds.length > 0
                    ? assignedIds.map((aid) => (order?.articles || []).find((a) => a.id === aid)?.name || aid).filter(Boolean)
                    : (order?.articles || []).map((a) => a.name).filter(Boolean);
                  const cColors = Array.isArray(cust.selectedColors) && cust.selectedColors.length > 0
                    ? cust.selectedColors
                    : Object.values(cust.articleColors || {}).flat().filter(Boolean);
                  const uniqueCols = Array.from(new Set(cColors));
                  const fallbackPcs = Number(cust.totalPieces || cust.totalQty || 0) || Math.round((Number(order?.totalGarments) || 0) / Math.max(1, customerList.length));
                  grandCustPcs += fallbackPcs;
                  rowsJsx.push(
                    <tr key={cust.id || ci}>
                      <td className="px-3 text-muted font-monospace">{ci + 1}</td>
                      <td className="px-3 fw-bold text-dark">{cName}</td>
                      <td className="px-3 text-dark">{artNames.join(' + ') || '—'}</td>
                      <td className="px-3 text-secondary">{uniqueCols.join(', ') || '—'}</td>
                      <td className="px-3 text-muted">—</td>
                      <td className="px-3 text-end font-monospace fw-bold text-primary">{fallbackPcs.toLocaleString()} pcs</td>
                    </tr>
                  );
                  return;
                }

                const custTotalPcs = breakdown.reduce((s, b) => s + b.pcs, 0);
                grandCustPcs += custTotalPcs;

                breakdown.forEach((entry, bIdx) => {
                  rowsJsx.push(
                    <tr key={`${cust.id || ci}_${entry.key}`}>
                      {bIdx === 0 && (
                        <>
                          <td rowSpan={breakdown.length} className="px-3 text-muted font-monospace align-middle bg-white">{ci + 1}</td>
                          <td rowSpan={breakdown.length} className="px-3 fw-bold text-dark align-middle bg-white">
                            <div>{cName}</div>
                            <div className="text-primary font-monospace small mt-0.5">{custTotalPcs.toLocaleString()} pcs total</div>
                          </td>
                        </>
                      )}
                      <td className="px-3 fw-semibold text-dark">{entry.artName}</td>
                      <td className="px-3 text-dark">{entry.colName}</td>
                      <td className="px-3">
                        <div className="d-flex flex-column gap-1">
                          {entry.seriesItems.map((si, sIdx) => (
                            <div key={`${si.seriesName}_${sIdx}`} className="d-flex flex-wrap align-items-center gap-1">
                              {si.seriesName && (
                                <span className="badge bg-primary-subtle text-primary border border-primary-subtle fw-semibold">
                                  {si.seriesName}
                                </span>
                              )}
                              {si.sizePairs.map(({ sz, q }) => (
                                <span key={sz} className="badge bg-light text-dark border font-monospace">
                                  {sz}{q > 0 ? `: ${q}` : ''}
                                </span>
                              ))}
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 text-end font-monospace fw-bold text-primary">{entry.pcs.toLocaleString()} pcs</td>
                    </tr>
                  );
                });
              });

              return (
                <>
                  {rowsJsx}
                  <tr className="bg-light fw-bold">
                    <td colSpan={5} className="px-3 py-2.5 text-end text-dark">Grand Total (All Customers):</td>
                    <td className="px-3 py-2.5 text-end font-monospace text-primary">{grandCustPcs.toLocaleString()} pcs</td>
                  </tr>
                </>
              );
            })()}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="p-3 p-md-4" style={{ backgroundColor: '#f8fafc', minHeight: '100vh', color: '#1e293b' }}>
      {/* Toast Feedback */}
      {showToast && (
        <div
          className="position-fixed bottom-0 end-0 m-4 p-3 rounded-3 shadow-lg text-white d-flex align-items-center gap-2"
          style={{ backgroundColor: '#10b981', zIndex: 9999, transition: 'all 0.3s ease' }}
        >
          <i className="ti ti-check" style={{ fontSize: '18px', lineHeight: 1 }}></i>
          <span className="fw-medium">{toastMessage}</span>
        </div>
      )}

      {/* =========================================================================
       * 1. TOP HEADER (Style Name, Status Badge, Order Number, Order Date)
       * ========================================================================= */}
      <div className="d-flex justify-content-between align-items-start mb-4">
        <div className="d-flex align-items-start gap-3">
          <button
            type="button"
            className="btn btn-white border rounded-3 d-flex align-items-center justify-content-center shadow-xs text-secondary mt-1"
            data-local-back-confirm="true"
            onClick={handleAttemptDetailBack}
            title="Back to Orders List"
            style={{ width: '40px', height: '40px', backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}
          >
            <i className="ti ti-arrow-left" style={{ fontSize: '18px', lineHeight: 1 }}></i>
          </button>
          <div>
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <h3 className="fw-bold text-dark mb-0" style={{ fontSize: '24px' }}>
                {autoCapitalizeWords(order.styleName || 'Kurta')}
              </h3>
              <span
                className={`badge border rounded-2 px-2.5 py-1 fw-medium d-inline-flex align-items-center gap-1.5 ${confirmed
                  ? 'bg-success-subtle text-success border-success-subtle'
                  : (order.status === 'Draft' && !order.hasProceededToNextStep)
                    ? 'bg-light text-secondary border-secondary-subtle'
                    : 'bg-warning-subtle text-warning border-warning-subtle'
                  }`}
                style={{ fontSize: '12px' }}
              >
                <i className={confirmed ? 'ti ti-check text-success' : (order.status === 'Draft' && !order.hasProceededToNextStep) ? 'ti ti-file-text text-muted' : 'ti ti-clock text-warning'} style={{ fontSize: '13px', lineHeight: 1 }}></i>
                {confirmed ? 'Confirmed' : (order.status || 'Pending Confirmation')}
              </span>
            </div>
            <div className="d-flex align-items-center gap-3 text-muted small mt-1 flex-wrap">
              <span className="d-flex align-items-center gap-1.5 font-monospace">
                <i className="ti ti-hash" style={{ fontSize: '14px', lineHeight: 1 }}></i> {order.id || 'RD-2610-0002'}
              </span>
              <span className="d-flex align-items-center gap-1.5">
                <i className="ti ti-calendar" style={{ fontSize: '14px', lineHeight: 1 }}></i> {formatDate(order.orderDate)}
              </span>
            </div>
            {carriedForwardSummary.colourOrder.length > 0 && (() => {
              const allArtsMap = new Map();
              carriedForwardSummary.colourOrder.forEach(col => {
                const grp = carriedForwardSummary.colourGroups[col];
                grp.articlesOrder.forEach(art => {
                  const row = grp.combinedRows[art];
                  if (!row) return;
                  if (!allArtsMap.has(art)) {
                    allArtsMap.set(art, { name: art, total: 0, colors: [], sizes: {} });
                  }
                  const entry = allArtsMap.get(art);
                  entry.total += row.total || 0;
                  if ((row.total || 0) > 0) {
                    entry.colors.push({ col, pcs: row.total });
                  }
                  Object.entries(row.cells || {}).forEach(([sz, q]) => {
                    entry.sizes[sz] = (entry.sizes[sz] || 0) + (parseInt(q, 10) || 0);
                  });
                });
              });

              const allArts = Array.from(allArtsMap.values())
                .filter(a => a.total > 0)
                .sort((a, b) => {
                  const aMain = mainArticlesList.some(ma => ma.toLowerCase() === (a.name || '').toLowerCase()) ? 0 : 1;
                  const bMain = mainArticlesList.some(ma => ma.toLowerCase() === (b.name || '').toLowerCase()) ? 0 : 1;
                  return aMain - bMain;
                });
              if (allArts.length === 0) return null;

              return (
                <div
                  className="d-flex align-items-center gap-2 mt-1.5 flex-wrap text-muted"
                  style={{ fontSize: '12px' }}
                >
                  {allArts.map((artObj, aIdx) => {
                    const sizeText = Object.entries(artObj.sizes).map(([sz, q]) => `${sz}: ${q}`).join(' • ');
                    const isMainArt = mainArticlesList.some(ma => ma.toLowerCase() === (artObj.name || '').toLowerCase());
                    return (
                      <React.Fragment key={artObj.name}>
                        {aIdx > 0 && <span className="text-muted">|</span>}
                        <span
                          className={`d-inline-flex align-items-center gap-1 flex-wrap ${isMainArt ? 'rounded px-2 py-0.5' : ''}`}
                          style={isMainArt ? { backgroundColor: '#eef2ff', border: '1px solid #c7d2fe' } : undefined}
                        >
                          {isMainArt && (
                            <span
                              className="badge fw-bold text-white"
                              style={{ backgroundColor: '#2e37a4', fontSize: '10px', padding: '2px 5px' }}
                            >
                              Main
                            </span>
                          )}
                          <span className={`fw-semibold ${isMainArt ? '' : 'text-dark'}`} style={isMainArt ? { color: '#1e1b4b' } : undefined}>{artObj.name}:</span>
                          <span className={`font-monospace fw-semibold ${isMainArt ? '' : 'text-dark'}`} style={isMainArt ? { color: '#2e37a4' } : undefined}>{artObj.total.toLocaleString()} pcs</span>
                          {artObj.colors.length > 0 && (
                            <span className="d-inline-flex align-items-center gap-1" style={{ fontSize: '11.5px' }}>
                              ({artObj.colors.map((c, ci) => (
                                <span key={c.col} className="d-inline-flex align-items-center gap-1">
                                  <span
                                    className="rounded-circle d-inline-block"
                                    style={{
                                      width: '8px',
                                      height: '8px',
                                      backgroundColor: resolveFabricColorHex(c.col) || '#64748b',
                                      border: '1px solid #cbd5e1'
                                    }}
                                  />
                                  <span>{c.col}: {c.pcs}</span>
                                  {ci < artObj.colors.length - 1 ? ',' : ''}
                                </span>
                              ))})
                            </span>
                          )}
                          {sizeText && (
                            <span className="font-monospace" style={{ fontSize: '11px' }}>
                              [{sizeText}]
                            </span>
                          )}
                        </span>
                      </React.Fragment>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Header Right Action Buttons & Menu */}
        <div className="d-flex align-items-center gap-2">
          {isOrderSummaryMode && (
            <button
              type="button"
              className="btn btn-outline-primary btn-sm d-flex align-items-center gap-1.5 px-3 py-1.5 rounded-3 fw-semibold shadow-xs"
              onClick={() => setIsOrderSummaryMode(false)}
              title="Edit Fabric Consumption, Accessories & Order Details"
            >
              <i className="ti ti-edit fs-14"></i>
              <span>Edit</span>
            </button>
          )}
          {!isOrderSummaryMode && onEditSection && (
            <button
              type="button"
              className="btn btn-outline-primary btn-sm d-flex align-items-center gap-1.5 px-3 py-1.5 rounded-3 fw-semibold shadow-xs text-nowrap flex-shrink-0"
              onClick={() => onEditSection('all')}
              title="Edit order details, styles, and customer quantities"
            >
              <i className="ti ti-edit fs-14"></i>
              <span>{order?.status === 'Draft' && !order?.hasProceededToNextStep ? 'Edit Draft Order' : 'Edit Order'}</span>
            </button>
          )}
        </div>
      </div>

      {isOrderSummaryMode ? (
        <div className="d-flex flex-column gap-4">
          {/* Summary KPI Strip */}
          <div className="row g-3">
            <div className="col-6 col-md-2">
              <div className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100">
                <div className="text-muted small fw-semibold">Customers</div>
                <div className="fs-4 fw-bold text-primary">{customerList.length}</div>
              </div>
            </div>
            <div className="col-6 col-md-2">
              <div className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100">
                <div className="text-muted small fw-semibold">Articles</div>
                <div className="fs-4 fw-bold text-dark">{articlesList.length}</div>
              </div>
            </div>
            <div className="col-6 col-md-2">
              <div className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100">
                <div className="text-muted small fw-semibold">Unique Colors</div>
                <div className="fs-4 fw-bold text-dark">{uniqueColorsCount}</div>
              </div>
            </div>
            <div className="col-6 col-md-2">
              <div className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100">
                <div className="text-muted small fw-semibold">Total Qty</div>
                <div className="fs-4 fw-bold text-dark font-monospace">
                  {(Number(order?.totalGarments) || fabricSummaryRows.reduce((s, r) => s + (r.pcs || 0), 0)).toLocaleString()} pcs
                </div>
              </div>
            </div>
            <div className="col-6 col-md-2">
              <div className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100">
                <div className="text-muted small fw-semibold">Dyed Fabric</div>
                <div className="fs-4 fw-bold text-primary font-monospace">
                  {((consumptionRows || []).reduce((s, r) => {
                    const pcs = parseInt(r.pcs, 10) || 0;
                    const rate = parseFloat(r.dyedRate) || parseFloat(r.dyedPerPiece) || 0;
                    return s + (rate > 0 ? rate * pcs : (parseFloat(r.totalDyed) || 0));
                  }, 0) || Number(order?.totalFabricDyed) || 0).toFixed(1)} m
                </div>
              </div>
            </div>
            <div className="col-6 col-md-2">
              <div className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100">
                <div className="text-muted small fw-semibold">Greige Fabric</div>
                <div className="fs-4 fw-bold text-success font-monospace">
                  {((consumptionRows || []).reduce((s, r) => {
                    const pcs = parseInt(r.pcs, 10) || 0;
                    const groupKey = `${r.articleName}___${r.fabricQuality}___${r.role}`;
                    const sourcingKey = `${r.articleName}_${r.fabricQuality}`;
                    const artSourcing = (articleSourcing[groupKey] || articleSourcing[sourcingKey] || r.source || 'Greige').toLowerCase();
                    const isDyed = artSourcing.includes('dyed');
                    const dyedRate = parseFloat(r.dyedRate) || parseFloat(r.dyedPerPiece) || 0;
                    const shrink = isDyed ? 0 : getFabricMasterShrinkage(r.fabricQuality);
                    const greigeRate = isDyed ? dyedRate : (shrink < 100 ? dyedRate * (1 + shrink / 100) : dyedRate);
                    return s + (greigeRate > 0 ? greigeRate * pcs : (parseFloat(r.totalGreige) || 0));
                  }, 0) || Number(order?.totalFabricGreige) || 0).toFixed(1)} m
                </div>
              </div>
            </div>
          </div>

          {/* 2. Fabric & Color Consumption Summary */}
          <div className="card border-0 shadow-sm rounded-4 overflow-hidden bg-white">
            <div className="card-header bg-white py-3 px-4 border-bottom d-flex justify-content-between align-items-center">
              <h6 className="fw-bold text-dark mb-0">
                <i className="ti ti-layers-intersect text-success me-2"></i>Fabric &amp; Color Consumption Summary
              </h6>
              <div className="d-flex align-items-center gap-2">
                {!confirmed && (
                  <button
                    type="button"
                    onClick={handleConfirmOrder}
                    className="btn btn-success btn-sm px-3 fw-semibold d-flex align-items-center gap-1"
                  >
                    <i className="ti ti-circle-check fs-14"></i>
                    <span>Confirm Order</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn btn-light border btn-sm px-3 fw-semibold"
                >
                  <i className="ti ti-printer me-1"></i> Print
                </button>
              </div>
            </div>
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0" style={{ fontSize: '13px' }}>
                <thead className="bg-light">
                  <tr>
                    <th className="py-2.5 px-3 text-muted small fw-bold">ARTICLE</th>
                    <th className="py-2.5 px-3 text-muted small fw-bold">FABRIC QUALITY</th>
                    <th className="py-2.5 px-3 text-muted small fw-bold">COLOR</th>
                    <th className="py-2.5 px-3 text-muted small fw-bold">WIDTH</th>
                    <th className="py-2.5 px-3 text-muted small fw-bold text-end">PCS</th>
                    <th className="py-2.5 px-3 text-muted small fw-bold text-end">DYED (M)</th>
                    <th className="py-2.5 px-3 text-muted small fw-bold text-end">GREIGE (M)</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const activeRows = (consumptionRows || []).filter((r) => (parseInt(r.pcs, 10) || 0) > 0);
                    if (activeRows.length === 0) {
                      return (
                        <tr>
                          <td colSpan={7} className="text-center py-4 text-muted">No fabric consumption rows entered yet. Click Edit to fill consumption.</td>
                        </tr>
                      );
                    }
                    let sumPcs = 0;
                    let sumDyed = 0;
                    let sumGreige = 0;
                    const primaryRowByArtColor = new Map();
                    activeRows.forEach((r, i) => {
                      const k = `${(r.articleName || r.article || '').trim().toLowerCase()}___${(r.colorName || r.color || '').trim().toLowerCase()}`;
                      if (!primaryRowByArtColor.has(k) || r.isMainFabric) {
                        primaryRowByArtColor.set(k, i);
                      }
                    });
                    const trs = activeRows.map((r, idx) => {
                      const pcs = parseInt(r.pcs, 10) || 0;
                      const k = `${(r.articleName || r.article || '').trim().toLowerCase()}___${(r.colorName || r.color || '').trim().toLowerCase()}`;
                      const isPrimaryPcsRow = primaryRowByArtColor.get(k) === idx;
                      const groupKey = `${r.articleName}___${r.fabricQuality}___${r.role}`;
                      const sourcingKey = `${r.articleName}_${r.fabricQuality}`;
                      const artSourcing = (articleSourcing[groupKey] || articleSourcing[sourcingKey] || r.source || 'Greige').toLowerCase();
                      const isDyed = artSourcing.includes('dyed');
                      const dyedRate = parseFloat(r.dyedRate) || parseFloat(r.dyedPerPiece) || 0;
                      const shrink = isDyed ? 0 : getFabricMasterShrinkage(r.fabricQuality);
                      const greigeRate = isDyed ? dyedRate : (shrink < 100 ? dyedRate * (1 + shrink / 100) : dyedRate);
                      const dyed = dyedRate > 0 ? dyedRate * pcs : (parseFloat(r.totalDyed) || 0);
                      const greige = greigeRate > 0 ? greigeRate * pcs : (parseFloat(r.totalGreige) || 0);
                      if (isPrimaryPcsRow) sumPcs += pcs;
                      sumDyed += dyed;
                      sumGreige += greige;
                      return (
                        <tr key={r.key || idx}>
                          <td className="px-3 fw-semibold text-dark">{r.articleName || r.article || '—'}</td>
                          <td className="px-3 text-dark">{r.fabricQuality || r.fabricName || '—'}</td>
                          <td className="px-3 text-dark">{r.colorName || r.color || '—'}</td>
                          <td className="px-3 font-monospace text-secondary">{r.width || '—'}</td>
                          <td className="px-3 text-end font-monospace">{isPrimaryPcsRow ? pcs.toLocaleString() : <span className="text-muted">—</span>}</td>
                          <td className="px-3 text-end font-monospace">{dyed.toFixed(1)} m</td>
                          <td className="px-3 text-end font-monospace fw-bold text-success">{greige.toFixed(1)} m</td>
                        </tr>
                      );
                    });
                    return (
                      <>
                        {trs}
                        <tr className="bg-light fw-bold">
                          <td colSpan={4} className="px-3 py-2.5 text-end text-dark">Grand Total (Fabric):</td>
                          <td className="px-3 py-2.5 text-end font-monospace">{sumPcs.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-end font-monospace text-primary">{sumDyed.toFixed(1)} m</td>
                          <td className="px-3 py-2.5 text-end font-monospace text-success">{sumGreige.toFixed(1)} m</td>
                        </tr>
                      </>
                    );
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Draft Order Notice Banner */}
          {order?.status === 'Draft' && !order?.hasProceededToNextStep && (
            <div className="alert border-0 shadow-xs rounded-4 p-3 mb-4 d-flex align-items-center justify-content-between flex-wrap gap-2" style={{ backgroundColor: '#fffbeb', border: '1px solid #fef3c7' }}>
              <div className="d-flex align-items-center gap-2.5">
                <div className="p-2 rounded-3 text-warning bg-white shadow-xs d-flex align-items-center justify-content-center" style={{ width: '38px', height: '38px' }}>
                  <i className="ti ti-file-text fs-5"></i>
                </div>
                <div>
                  <div className="fw-bold text-dark fs-14">This Sales Order is currently saved as a Draft</div>
                  <div className="text-muted small" style={{ fontSize: '12px' }}>
                    You can edit style info, configure articles, size matrices, and customer breakdowns to proceed to the next step.
                  </div>
                </div>
              </div>
              {onEditSection && (
                <button
                  type="button"
                  className="btn text-white btn-sm px-3 py-2 rounded-3 fw-semibold shadow-sm d-inline-flex align-items-center gap-1.5"
                  style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                  onClick={() => onEditSection('all')}
                >
                  <i className="ti ti-edit"></i>
                  <span>Continue Editing Draft</span>
                  <i className="ti ti-arrow-right"></i>
                </button>
              )}
            </div>
          )}

          {/* =========================================================================
       * 2. FIVE KPI METRIC CARDS (Customers, Total Colors, Unique Colors, Articles, Total Qty)
       * ========================================================================= */}
          <div className="row g-3 mb-4">
            {/* Card 1: Customers */}
            <div className="col-12 col-sm-6 col-lg">
              <div className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100 d-flex flex-row align-items-center gap-3">
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center text-white shadow-xs flex-shrink-0"
                  style={{ width: '44px', height: '44px', background: '#10b981', borderRadius: '10px' }}
                >
                  <i className="ti ti-users" style={{ fontSize: '22px', lineHeight: 1 }}></i>
                </div>
                <div>
                  <div className="text-muted small fw-medium" style={{ fontSize: '13px' }}>Customers</div>
                  <div className="fs-3 fw-bold text-dark lh-1 mt-1">{customerCount}</div>
                </div>
              </div>
            </div>

            {/* Card 2: Total Colors */}
            <div className="col-12 col-sm-6 col-lg">
              <div className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100 d-flex flex-row align-items-center gap-3">
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center text-white shadow-xs flex-shrink-0"
                  style={{ width: '44px', height: '44px', background: '#c026d3', borderRadius: '10px' }}
                >
                  <i className="ti ti-palette" style={{ fontSize: '22px', lineHeight: 1 }}></i>
                </div>
                <div>
                  <div className="text-muted small fw-medium" style={{ fontSize: '13px' }}>Total Colors</div>
                  <div className="fs-3 fw-bold text-dark lh-1 mt-1">{totalColorsCount}</div>
                </div>
              </div>
            </div>

            {/* Card 3: Unique Colors */}
            <div className="col-12 col-sm-6 col-lg">
              <div className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100 d-flex flex-row align-items-center gap-3">
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center text-white shadow-xs flex-shrink-0"
                  style={{ width: '44px', height: '44px', background: '#e11d48', borderRadius: '10px' }}
                >
                  <i className="ti ti-color-swatch" style={{ fontSize: '22px', lineHeight: 1 }}></i>
                </div>
                <div>
                  <div className="text-muted small fw-medium" style={{ fontSize: '13px' }}>Unique Colors</div>
                  <div className="fs-3 fw-bold text-dark lh-1 mt-1">{uniqueColorsCount}</div>
                </div>
              </div>
            </div>

            {/* Card 4: Articles */}
            <div className="col-12 col-sm-6 col-lg">
              <div className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100 d-flex flex-row align-items-center gap-3">
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center text-white shadow-xs flex-shrink-0"
                  style={{ width: '44px', height: '44px', background: '#4f46e5', borderRadius: '10px' }}
                >
                  <i className="ti ti-shirt" style={{ fontSize: '22px', lineHeight: 1 }}></i>
                </div>
                <div>
                  <div className="text-muted small fw-medium" style={{ fontSize: '13px' }}>Articles</div>
                  <div className="fs-3 fw-bold text-dark lh-1 mt-1">{articlesCount}</div>
                </div>
              </div>
            </div>

            {/* Card 5: Total Qty */}
            <div className="col-12 col-sm-6 col-lg">
              <div className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100 d-flex flex-row align-items-center gap-3">
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center text-white shadow-xs flex-shrink-0"
                  style={{ width: '44px', height: '44px', background: '#0284c7', borderRadius: '10px' }}
                >
                  <i className="ti ti-box" style={{ fontSize: '22px', lineHeight: 1 }}></i>
                </div>
                <div>
                  <div className="text-muted small fw-medium" style={{ fontSize: '13px' }}>
                    {mainArticleName ? `Total Qty (${mainArticleName})` : 'Total Qty'}
                  </div>
                  <div className="fs-3 fw-bold text-dark lh-1 mt-1">{totalQty}</div>
                </div>
              </div>
            </div>
          </div>

          {/* =========================================================================
       * 5. ORDER INFORMATION CARD
       * ========================================================================= */}
          <div
            className="card border-0 shadow-sm rounded-4 bg-white"
            style={{
              border: '1px solid #e2e8f0',
              padding: '24px',
              marginBottom: '24px',
              borderRadius: '14px',
              backgroundColor: '#ffffff'
            }}
          >
            <div className="d-flex align-items-center" style={{ gap: '14px', marginBottom: '20px' }}>
              <div
                className="rounded-3 d-flex align-items-center justify-content-center text-white shadow-xs flex-shrink-0"
                style={{ width: '38px', height: '38px', minWidth: '38px', backgroundColor: '#2e37a4', borderRadius: '10px' }}
              >
                <i className="ti ti-tag" style={{ fontSize: '18px', lineHeight: 1 }}></i>
              </div>
              <h6 className="fw-bold text-dark mb-0" style={{ fontSize: '16px' }}>Order Information</h6>
            </div>

            <div className="row g-3">
              <div className="col-12 col-sm-6 col-md-3">
                <div className="rounded-3 bg-light d-flex align-items-center border" style={{ padding: '14px 18px', gap: '14px', borderColor: '#f1f5f9', borderRadius: '10px' }}>
                  <i className="ti ti-calendar text-secondary" style={{ fontSize: '22px', lineHeight: 1 }}></i>
                  <div>
                    <span className="text-muted small d-block" style={{ fontSize: '12px' }}>Order Date</span>
                    <span className="fw-bold text-dark" style={{ fontSize: '14.5px' }}>{formatDate(order.orderDate)}</span>
                  </div>
                </div>
              </div>
              <div className="col-12 col-sm-6 col-md-3">
                <div className="rounded-3 bg-light d-flex align-items-center border" style={{ padding: '14px 18px', gap: '14px', borderColor: '#f1f5f9', borderRadius: '10px' }}>
                  <span className="fw-bold text-secondary" style={{ fontSize: '22px', lineHeight: 1 }}>#</span>
                  <div>
                    <span className="text-muted small d-block" style={{ fontSize: '12px' }}>Order Number</span>
                    <span className="fw-bold text-dark font-monospace" style={{ fontSize: '14.5px' }}>{order.id || 'RD-2610-0002'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* =========================================================================
       * 6. ARTICLES (N) CARD
       * ========================================================================= */}
          <div
            className="card border-0 shadow-sm rounded-4 bg-white"
            style={{
              border: '1px solid #e2e8f0',
              padding: '24px',
              marginBottom: '24px',
              borderRadius: '14px',
              backgroundColor: '#ffffff'
            }}
          >
            <div className="d-flex align-items-center" style={{ gap: '14px', marginBottom: '20px' }}>
              <div
                className="rounded-3 d-flex align-items-center justify-content-center text-white shadow-xs flex-shrink-0"
                style={{ width: '38px', height: '38px', minWidth: '38px', backgroundColor: '#3b82f6', borderRadius: '10px' }}
              >
                <i className="ti ti-shirt" style={{ fontSize: '18px', lineHeight: 1 }}></i>
              </div>
              <h6 className="fw-bold text-dark mb-0" style={{ fontSize: '16px' }}>
                Articles ({articlesCount})
              </h6>
            </div>

            {articlesList.map((art, aIdx) => {
              const isExpanded = !!expandedArticles[aIdx];
              const isBottom = /pant|plazo|palazzo|pajama|salwar|bottom|trouser/i.test(art.name || '');
              const artIcon = art.icon || (isBottom ? '👖' : '👕');
              const hasFabric = Boolean(art.fabricQuality && art.fabricQuality.trim() !== '');
              const hasLength = Boolean(art.avgGarmentLength && String(art.avgGarmentLength).trim() !== '' && !isNaN(parseFloat(art.avgGarmentLength)));

              return (
                <div key={aIdx} className="border rounded-4 overflow-hidden mb-3" style={{ borderColor: '#e2e8f0' }}>
                  {/* Accordion Header */}
                  <div
                    className="p-3 d-flex justify-content-between align-items-center cursor-pointer"
                    style={{ backgroundColor: '#f8fafd' }}
                    onClick={() => toggleArticleAccordion(aIdx)}
                  >
                    <div className="d-flex align-items-center gap-3">
                      <div
                        className="rounded-3 d-flex align-items-center justify-content-center text-white shadow-xs flex-shrink-0"
                        style={{ width: '40px', height: '40px', background: 'linear-gradient(135deg, #6366f1 0%, #3b82f6 100%)', borderRadius: '10px' }}
                      >
                        <span style={{ fontSize: '20px', lineHeight: 1 }}>{artIcon}</span>
                      </div>
                      <div>
                        <h6 className="fw-bold text-dark mb-0" style={{ fontSize: '15px' }}>{art.name || 'Article'}</h6>
                        <span className="text-muted small" style={{ fontSize: '12px' }}>{art.name || 'Article'}</span>
                      </div>
                    </div>

                    <div className="d-flex align-items-center gap-3">
                      <div className="text-end">
                        <span className="text-muted small d-flex align-items-center gap-1.5 justify-content-end" style={{ fontSize: '12px' }}>
                          <i className="ti ti-box" style={{ fontSize: '14px', lineHeight: 1 }}></i> Quantity
                        </span>
                        <span className="fw-bold" style={{ color: '#2563eb', fontSize: '15px' }}>
                          {art.totalPieces !== undefined && art.totalPieces !== null ? art.totalPieces : (order?.totalGarments || 0)} pcs
                        </span>
                      </div>
                      <i className={`ti ti-chevron-${isExpanded ? 'up' : 'down'} text-muted`} style={{ fontSize: '18px', lineHeight: 1 }}></i>
                    </div>
                  </div>

                  {/* Accordion Expanded Body */}
                  {isExpanded && (
                    <div className="p-3 bg-white">
                      {/* Fabric Banner — Loop through all fabrics configured for this article */}
                      {(() => {
                        const fabricsToShow = (Array.isArray(art.fabrics) && art.fabrics.length > 0)
                          ? art.fabrics
                          : (art.fabricQuality ? [{ fabricQuality: art.fabricQuality, role: 'Main' }] : []);

                        if (fabricsToShow.length === 0) return null;

                        return fabricsToShow.map((fb, fbIdx) => {
                          const fQuality = fb.fabricQuality || fb.fabricName || fb.quality || art.fabricQuality;
                          if (!fQuality) return null;
                          return (
                            <div
                              key={fbIdx}
                              className="p-2.5 px-3 rounded-3 d-flex align-items-center gap-2 mb-2"
                              style={{ backgroundColor: '#f8fafc', border: '1px solid #f1f5f9' }}
                            >
                              <span className="text-warning fs-5">🥞</span>
                              <span className="text-secondary small fw-medium">
                                Fabric: <strong className="text-dark">{fQuality}</strong>
                                {fb.role && (
                                  <span className="badge bg-light text-secondary border ms-2">
                                    {autoCapitalizeWords(fb.role)}
                                  </span>
                                )}
                              </span>
                            </div>
                          );
                        });
                      })()}

                      {/* Avg Length Bar — Only show if user actually entered avg length */}
                      {hasLength ? (
                        <div
                          className="p-2.5 px-3 rounded-3 d-flex justify-content-between align-items-center border"
                          style={{ backgroundColor: '#f8fafc', borderColor: '#e2e8f0' }}
                        >
                          <div className="d-flex align-items-center gap-2">
                            <span className="text-secondary small fw-medium">
                              # Avg. Length:
                            </span>
                            {editingLengthIdx === aIdx ? (
                              <div className="d-flex align-items-center gap-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  className="form-control form-control-sm"
                                  style={{ width: '90px' }}
                                  value={tempLengthVal}
                                  onChange={(e) => setTempLengthVal(e.target.value)}
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  className="btn btn-sm text-white py-0 px-2 rounded-2"
                                  style={{ backgroundColor: '#2e37a4' }}
                                  onClick={() => {
                                    art.avgGarmentLength = tempLengthVal;
                                    setEditingLengthIdx(null);
                                  }}
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <strong className="text-dark small">
                                {(() => {
                                  const isDupatta = /dupatta|stole|chunri|scarf/i.test((art.name || art.articleName || '').trim());
                                  return `${parseFloat(art.avgGarmentLength).toFixed(2)} ${isDupatta ? 'mts' : 'inches'}`;
                                })()}
                              </strong>
                            )}
                          </div>

                          {editingLengthIdx !== aIdx && (
                            <button
                              type="button"
                              className="btn btn-link text-primary p-0 text-decoration-none"
                              onClick={() => {
                                setTempLengthVal(art.avgGarmentLength);
                                setEditingLengthIdx(aIdx);
                              }}
                              title="Edit Avg Length"
                            >
                              <i className="ti ti-edit" style={{ fontSize: '16px', lineHeight: 1 }}></i>
                            </button>
                          )}
                        </div>
                      ) : null}

                      {/* Empty state if neither fabric nor avg length is configured */}
                      {!hasFabric && !hasLength && (
                        <div className="text-muted small py-1.5 px-2 fst-italic">
                          No fabric or average length specified for this article.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* =========================================================================
       * 8. PHOTOS (N) CARD
       * ========================================================================= */}
          <div
            className="card border-0 shadow-sm rounded-4 bg-white"
            style={{
              border: '1px solid #e2e8f0',
              padding: '24px',
              marginBottom: '24px',
              borderRadius: '14px',
              backgroundColor: '#ffffff'
            }}
          >
            <div className="d-flex align-items-center" style={{ gap: '14px', marginBottom: '20px' }}>
              <div
                className="rounded-3 d-flex align-items-center justify-content-center text-white shadow-xs flex-shrink-0"
                style={{ width: '38px', height: '38px', minWidth: '38px', backgroundColor: '#6366f1', borderRadius: '10px' }}
              >
                <i className="ti ti-camera" style={{ fontSize: '18px', lineHeight: 1 }}></i>
              </div>
              <h6 className="fw-bold text-dark mb-0" style={{ fontSize: '16px' }}>Photos ({photos.length})</h6>
            </div>

            {/* File Select Row (Uploads automatically on selection, no Upload button needed) */}
            <div className="row g-2 align-items-end mb-4">
              <div className="col-12 col-sm-4 col-md-3">
                <label className="form-label small text-muted mb-1">Type</label>
                <select
                  className="form-select form-select-sm rounded-3 bg-white"
                  value={photoType}
                  onChange={(e) => setPhotoType(e.target.value)}
                >
                  <option value="Reference">Reference</option>
                  <option value="Fabric Swatch">Fabric Swatch</option>
                  <option value="Sample">Sample</option>
                  <option value="QC Defect">QC Defect</option>
                </select>
              </div>
              <div className="col-12 col-sm-4 col-md-4">
                <label className="form-label small text-muted mb-1">Caption / Description</label>
                <input
                  type="text"
                  className="form-control form-control-sm rounded-3 bg-white"
                  placeholder="Optional description"
                  value={photoCaption}
                  onChange={(e) => setPhotoCaption(e.target.value)}
                />
              </div>
              <div className="col-12 col-sm-4 col-md-5">
                <label className="form-label small text-muted mb-1">File (Select to add directly)</label>
                <input
                  type="file"
                  accept="image/*,.pdf,.doc,.docx"
                  className="form-control form-control-sm rounded-3 bg-white"
                  onChange={handleFileSelect}
                />
              </div>
            </div>

            {/* Photos Empty State */}
            {photos.length === 0 ? (
              <div className="p-4 text-center rounded-3 bg-light border" style={{ borderColor: '#f1f5f9' }}>
                <div className="text-muted mb-2">
                  <i className="ti ti-photo text-secondary opacity-50" style={{ fontSize: '38px', lineHeight: 1 }}></i>
                </div>
                <p className="text-muted small mb-0">
                  No photos or files yet. Choose a file above to add reference images, fabric swatches, or samples.
                </p>
              </div>
            ) : (
              <div className="row g-3">
                {photos.map((p) => {
                  const hasImg = Boolean(p.url || p.dataUrl || (p.isImage && p.url));
                  return (
                    <div key={p.id} className="col-12 col-sm-6 col-md-4 col-lg-3">
                      <div
                        className="card border rounded-3 overflow-hidden shadow-2xs position-relative h-100 bg-white"
                        style={{ borderColor: '#e2e8f0', transition: 'box-shadow 0.2s ease' }}
                      >
                        {/* Close / Delete button on top-right corner */}
                        <button
                          type="button"
                          className="btn btn-sm btn-light rounded-circle shadow-sm position-absolute d-flex align-items-center justify-content-center"
                          style={{
                            top: '8px',
                            right: '8px',
                            width: '28px',
                            height: '28px',
                            padding: 0,
                            backgroundColor: '#ffffff',
                            border: '1.5px solid #ef4444',
                            color: '#ef4444',
                            zIndex: 10,
                            cursor: 'pointer',
                            boxShadow: '0 2px 6px rgba(0,0,0,0.15)'
                          }}
                          title="Remove file"
                          onClick={() => handleRemovePhoto(p.id)}
                        >
                          <i className="ti ti-x" style={{ fontSize: '14px', fontWeight: 'bold' }}></i>
                        </button>

                        {/* Image Thumbnail / File Preview */}
                        {hasImg ? (
                          <div
                            style={{
                              width: '100%',
                              height: '160px',
                              backgroundColor: '#f8fafc',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              overflow: 'hidden',
                              borderBottom: '1px solid #f1f5f9'
                            }}
                          >
                            <img
                              src={p.url || p.dataUrl}
                              alt={p.caption || p.fileName}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              onError={(e) => {
                                e.target.style.display = 'none';
                                if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex';
                              }}
                            />
                            <div
                              style={{
                                display: 'none',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: '100%',
                                height: '100%',
                                color: '#6366f1'
                              }}
                            >
                              <i className="ti ti-photo" style={{ fontSize: '36px' }}></i>
                            </div>
                          </div>
                        ) : (
                          <div
                            style={{
                              width: '100%',
                              height: '130px',
                              backgroundColor: '#f8fafc',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#64748b',
                              borderBottom: '1px solid #e2e8f0'
                            }}
                          >
                            <i className="ti ti-file-text" style={{ fontSize: '36px', color: '#6366f1' }}></i>
                            <span className="small text-muted text-truncate px-3 mt-1" style={{ maxWidth: '100%' }}>
                              {p.fileName}
                            </span>
                          </div>
                        )}

                        {/* Meta info */}
                        <div className="p-3 d-flex flex-column gap-1">
                          <div className="d-flex align-items-center justify-content-between gap-1 mb-1">
                            <span
                              className="badge fw-semibold rounded-pill px-2.5 py-1"
                              style={{
                                backgroundColor: '#eef2ff',
                                color: '#4361ee',
                                fontSize: '11px',
                                border: '1px solid #c7d2fe'
                              }}
                            >
                              {p.type || 'Reference'}
                            </span>
                            <span className="text-muted" style={{ fontSize: '11px' }}>{p.date}</span>
                          </div>
                          {p.caption && (
                            <strong className="text-dark small text-truncate" title={p.caption}>
                              {p.caption}
                            </strong>
                          )}
                          <span className="text-muted small text-truncate" style={{ fontSize: '11.5px' }} title={p.fileName}>
                            <i className="ti ti-paperclip me-1"></i>{p.fileName}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* =========================================================================
       * 9. ACTIVITY LOG (1) CARD
       * ========================================================================= */}
          <div
            className="card border-0 shadow-sm rounded-4 bg-white"
            style={{
              border: '1px solid #e2e8f0',
              padding: '24px',
              marginBottom: '24px',
              borderRadius: '14px',
              backgroundColor: '#ffffff'
            }}
          >
            <div className="d-flex align-items-center" style={{ gap: '14px', marginBottom: '20px' }}>
              <div
                className="rounded-3 d-flex align-items-center justify-content-center text-white shadow-xs flex-shrink-0"
                style={{ width: '38px', height: '38px', minWidth: '38px', backgroundColor: '#3b82f6', borderRadius: '10px' }}
              >
                <i className="ti ti-history" style={{ fontSize: '18px', lineHeight: 1 }}></i>
              </div>
              <h6 className="fw-bold text-dark mb-0" style={{ fontSize: '16px' }}>Activity Log (1)</h6>
            </div>

            <div className="p-3 rounded-3 bg-light border" style={{ borderColor: '#f1f5f9' }}>
              <div className="d-flex align-items-start gap-2.5">
                <span
                  className="badge px-2 py-1 rounded-2 fw-bold text-uppercase flex-shrink-0"
                  style={{ backgroundColor: '#dcfce7', color: '#16a34a', fontSize: '11px' }}
                >
                  CREATED
                </span>
                <div>
                  <div className="fw-semibold text-dark" style={{ fontSize: '14px' }}>
                    Order {order.id || 'RD-2610-0002'} created ({autoCapitalizeWords(order.styleName || 'Kurta')})
                  </div>
                  <div className="text-muted small" style={{ fontSize: '12px' }}>
                    {formatDate(order.orderDate)} &bull; order
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Dedicated Cutting PO Section (Above Customer-Wise Summary) */}
          {onNavigateToProcurement && (
            <div className="card border-0 shadow-sm rounded-4 bg-white mb-4 p-4 d-flex flex-row flex-wrap align-items-center justify-content-between gap-3">
              <div className="d-flex align-items-center gap-3">
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                  style={{ width: '38px', height: '38px', backgroundColor: '#eef2ff', color: '#4f46e5' }}
                >
                  <i className="ti ti-scissors fs-20"></i>
                </div>
                <div>
                  <h6 className="fw-bold text-dark mb-0" style={{ fontSize: '16px' }}>Cutting PO</h6>
                  <small className="text-muted">Create Cutting PO (P1) with pre-filled style &amp; colour</small>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm rounded-3 px-3 py-2 fw-semibold d-flex align-items-center gap-1.5"
                onClick={handleNavigateToCuttingPO}
              >
                <i className="ti ti-scissors"></i>
                <span>Create Cutting PO</span>
              </button>
            </div>
          )}

          {/* Carried-Forward Consolidated Colour-Wise Order Summary Card (replaces Customer-Wise Summary) */}
          {carriedForwardSummary.colourOrder.length > 0 && (
            <div className="bg-white rounded-4 border shadow-2xs p-3 p-md-4 mb-4" style={{ borderColor: '#e2e8f0' }}>
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                <div>
                  <h5 className="mb-0 fw-bold text-dark fs-15">Consolidated Colour-Wise Order Summary</h5>
                  <p className="mb-0 text-muted fs-11">
                    Combined quantities across all buyers by colour
                    {mainArticleName ? ` • Main Article: ${mainArticleName}` : ''}
                  </p>
                </div>
              </div>

              <div className="row g-3">
                {carriedForwardSummary.colourOrder.map(col => {
                  const grp = carriedForwardSummary.colourGroups[col];
                  const orderedSizes = Array.from(grp.sizesSet);
                  const isExpanded = Boolean(expandedCarriedColours[col]);
                  const dotColor = resolveFabricColorHex(col) || '#64748b';

                  return (
                    <div key={col} className="col-12 col-lg-6">
                      <div className="rounded-3 border bg-light p-3 h-100" style={{ borderColor: '#e2e8f0' }}>
                        <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
                          <div className="d-flex align-items-center gap-2">
                            <span className="rounded-circle d-inline-block flex-shrink-0" style={{ width: '14px', height: '14px', backgroundColor: dotColor, border: '1px solid #cbd5e1' }} />
                            <span className="fw-bold text-dark fs-14">{col}</span>
                            <span className="text-muted fs-11">
                              ({grp.buyerBreakdowns.map(bd => bd.buyerName).join(', ')})
                            </span>
                          </div>
                          {grp.buyerBreakdowns.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setExpandedCarriedColours(prev => ({ ...prev, [col]: !isExpanded }))}
                              className="btn btn-link btn-sm p-0 text-primary text-decoration-none fw-bold fs-11 d-inline-flex align-items-center gap-1"
                            >
                              <span>{isExpanded ? 'Hide Buyer Details' : 'Buyer Details'}</span>
                              <i className={`ti ${isExpanded ? 'ti-chevron-up' : 'ti-chevron-down'} fs-13`}></i>
                            </button>
                          )}
                        </div>

                        <div className="table-responsive bg-white rounded-3 border mb-2">
                          <table className="table table-sm mb-0 fs-12">
                            <thead className="table-light">
                              <tr>
                                <th>Article</th>
                                {orderedSizes.map(sz => <th key={sz} className="text-center">{sz}</th>)}
                                <th className="text-end">Total</th>
                              </tr>
                            </thead>
                            <tbody>
                              {grp.articlesOrder.map(art => {
                                const isMain = mainArticlesList.some(ma => ma.toLowerCase() === art.toLowerCase());
                                return (
                                  <tr key={art} style={isMain ? { backgroundColor: '#eef2ff' } : undefined}>
                                    <td className="fw-bold">
                                      {art}
                                      {isMain && (
                                        <span className="badge ms-1.5 fs-10 fw-bold text-white" style={{ backgroundColor: '#2e37a4' }}>Main</span>
                                      )}
                                    </td>
                                    {orderedSizes.map(sz => (
                                      <td key={sz} className="text-center">
                                        {grp.combinedRows[art]?.cells[sz] === undefined ? '—' : grp.combinedRows[art]?.cells[sz]}
                                      </td>
                                    ))}
                                    <td className="text-end fw-bold text-primary">{grp.combinedRows[art]?.total || 0}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {grp.buyerBreakdowns.length > 1 && isExpanded && (
                          <div className="d-flex flex-column gap-2">
                            {grp.buyerBreakdowns.map(bd => (
                              <div key={bd.buyerId} className="bg-white rounded-3 border p-2">
                                <div className="d-flex align-items-center justify-content-between mb-1">
                                  <span className="fw-bold text-dark fs-12">{bd.buyerName}</span>
                                </div>
                                <table className="table table-sm mb-0 fs-11">
                                  <thead>
                                    <tr className="text-muted">
                                      <th>Article</th>
                                      {bd.sizes.map(sz => <th key={sz} className="text-center">{sz}</th>)}
                                      <th className="text-end">Total</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {bd.articles.map(art => (
                                      <tr key={art}>
                                        <td className="fw-semibold">{art}</td>
                                        {bd.sizes.map(sz => {
                                          const v = bd.rows[art]?.cells[sz];
                                          return <td key={sz} className="text-center">{v === undefined ? '—' : v}</td>;
                                        })}
                                        <td className="text-end fw-bold text-primary">{bd.rows[art]?.total || 0}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* =========================================================================
       * 6. FABRIC COLOUR & CONSUMPTION CARD (Matching Image 3 & Image 4 Specifications)
       * ========================================================================= */}
          <div
            className="card border-0 shadow-sm rounded-4 bg-white overflow-hidden"
            style={{
              border: '1px solid #e2e8f0',
              marginBottom: '24px',
              borderRadius: '16px'
            }}
          >
            {/* Card Header (Rain Drop ERP Theme) */}
            <div
              className="d-flex align-items-center gap-3 p-3 px-4 bg-white"
              style={{ borderBottom: '1px solid #f1f5f9' }}
            >
              <div
                className="rounded-3 d-flex align-items-center justify-content-center text-primary shadow-xs"
                style={{
                  width: '40px',
                  height: '40px',
                  minWidth: '40px',
                  backgroundColor: '#eef2ff',
                  borderRadius: '10px'
                }}
              >
                <i className="ti ti-scissors fs-4"></i>
              </div>
              <div>
                <h5 className="fw-bold mb-0 text-dark" style={{ fontSize: '16.5px', letterSpacing: '-0.01em' }}>
                  Fabric Consumption &amp; Calculator
                </h5>
                <div className="text-muted small" style={{ fontSize: '12px' }}>
                  {consumptionRows.length} article-colour combinations
                </div>
              </div>
            </div>

            {/* Table container */}
            <div
              ref={consumptionTableWrapRef}
              className="table-responsive bg-white custom-horizontal-scroll"
              style={{
                overflowX: 'auto',
                overflowY: (!isConsumptionEditing && !showAllConsumptionArticles && articleSections.length > 2 && collapsedBomHeight > 0) ? 'hidden' : 'visible',
                maxHeight: (!isConsumptionEditing && !showAllConsumptionArticles && articleSections.length > 2 && collapsedBomHeight > 0) ? `${collapsedBomHeight}px` : 'none',
                WebkitOverflowScrolling: 'touch',
                border: 'none',
                paddingBottom: (!isConsumptionEditing && !showAllConsumptionArticles && articleSections.length > 2) ? '0px' : '40px'
              }}
            >
              <style>{`
            .excel-bom-table {
              border-collapse: collapse !important;
              border: 1px solid #cbd5e1 !important;
            }
            .excel-bom-table th,
            .excel-bom-table td {
              border: 1px solid #cbd5e1 !important;
              transition: none !important;
            }
            .excel-bom-table thead th {
              background-color: #f1f5f9 !important;
              color: #334155 !important;
              font-weight: 600 !important;
              border: 1px solid #cbd5e1 !important;
              padding: 8px 10px !important;
              user-select: none;
            }
            .excel-bom-table tbody tr {
              background-color: #ffffff !important;
              transition: none !important;
            }
            .excel-bom-table tbody tr:hover {
              background-color: #ffffff !important;
            }
            .excel-bom-table tbody tr:hover td {
              background-color: inherit !important;
            }
            .excel-bom-table * {
              transition: none !important;
              animation: none !important;
            }
            .excel-bom-table button:hover,
            .excel-bom-table input:hover,
            .excel-bom-table div:hover {
              box-shadow: none !important;
              transform: none !important;
            }
            .excel-bom-table input:focus {
              outline: 2px solid #2563eb !important;
              outline-offset: -1px !important;
              border-color: #2563eb !important;
              box-shadow: none !important;
            }
          `}</style>
              <table
                className="table align-middle mb-0 excel-bom-table"
                style={{
                  fontSize: '12px',
                  borderCollapse: 'collapse',
                  width: '100%',
                  border: '1px solid #cbd5e1'
                }}
              >
                <thead>
                  <tr>
                    <th style={{ fontWeight: 600, fontSize: '10.5px', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.02em', padding: '6px 5px', textAlign: 'left' }}>Article</th>
                    <th style={{ fontWeight: 600, fontSize: '10.5px', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.02em', padding: '6px 5px', textAlign: 'left' }}>Fabric</th>
                    <th style={{ fontWeight: 600, fontSize: '10.5px', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.02em', padding: '6px 5px', textAlign: 'left' }}>Process</th>
                    <th style={{ fontWeight: 600, fontSize: '10.5px', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.02em', padding: '6px 5px', textAlign: 'left' }}>Colour</th>
                    <th style={{ fontWeight: 600, fontSize: '10.5px', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.02em', padding: '6px 4px', textAlign: 'center' }}>
                      Width<br /><span style={{ fontSize: '9.5px', fontWeight: 500, color: '#64748b' }}>(in)</span>
                    </th>
                    <th style={{ fontWeight: 600, fontSize: '10.5px', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.02em', padding: '6px 4px', textAlign: 'center' }}>
                      Dyed<br /><span style={{ fontSize: '9.5px', fontWeight: 500, color: '#64748b' }}>(m/pc)</span>
                    </th>
                    {showShrinkColumn && (
                      <th style={{ fontWeight: 600, fontSize: '10.5px', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.02em', padding: '6px 4px', textAlign: 'center' }}>Shrink %</th>
                    )}
                    {showShrinkColumn && (
                      <th style={{ fontWeight: 600, fontSize: '10.5px', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.02em', padding: '6px 4px', textAlign: 'center' }}>
                        Greige<br /><span style={{ fontSize: '9.5px', fontWeight: 500, color: '#64748b' }}>(m/pc)</span>
                      </th>
                    )}
                    <th style={{ fontWeight: 600, fontSize: '10.5px', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.02em', padding: '6px 4px', textAlign: 'center' }}>Pcs</th>
                    <th style={{ fontWeight: 600, fontSize: '10.5px', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.02em', padding: '6px 4px', textAlign: 'center' }}>Total Dyed</th>
                    {showShrinkColumn && (
                      <th style={{ fontWeight: 600, fontSize: '10.5px', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.02em', padding: '6px 4px', textAlign: 'center' }}>Total Greige</th>
                    )}
                    <th style={{ fontWeight: 600, fontSize: '10.5px', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.02em', padding: '6px 4px', textAlign: 'center' }}>
                      Rate<br /><span style={{ fontSize: '9.5px', fontWeight: 500, color: '#64748b' }}>(₹/m)</span>
                    </th>
                    <th style={{ fontWeight: 600, fontSize: '10.5px', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.02em', padding: '6px 4px', textAlign: 'center' }}>
                      Amount<br /><span style={{ fontSize: '9.5px', fontWeight: 500, color: '#64748b' }}>(₹)</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {((!isConsumptionEditing && !showAllConsumptionArticles && articleSections.length > 2)
                    ? articleSections.slice(0, 2)
                    : articleSections
                  ).map((section, sIdx) => {
                    let isFirstRowOfArticle = true;
                    const primaryPcsGroupByColor = new Map();
                    const flatPcsMeta = [];
                    section.fabricGroups.forEach((fg, fgIdx) => {
                      fg.rows.forEach((r, rowIdx) => {
                        const cKey = (r.colorName || '').trim().toLowerCase();
                        if (!primaryPcsGroupByColor.has(cKey) || r.isMainFabric) {
                          primaryPcsGroupByColor.set(cKey, fgIdx);
                        }
                        flatPcsMeta.push({ fgIdx, rowIdx, colorKey: cKey });
                      });
                    });
                    const pcsCellMeta = new Map();
                    for (let i = 0; i < flatPcsMeta.length; i++) {
                      const cur = flatPcsMeta[i];
                      const prev = i > 0 ? flatPcsMeta[i - 1] : null;
                      if (prev && prev.colorKey === cur.colorKey) {
                        pcsCellMeta.set(`${cur.fgIdx}_${cur.rowIdx}`, { skip: true, rowSpan: 1 });
                      } else {
                        let span = 1;
                        while (i + span < flatPcsMeta.length && flatPcsMeta[i + span].colorKey === cur.colorKey) {
                          span++;
                        }
                        pcsCellMeta.set(`${cur.fgIdx}_${cur.rowIdx}`, { skip: false, rowSpan: span });
                      }
                    }

                    return section.fabricGroups.map((group, gIdx) => {
                      const isDyedSourced = group.sourcing === 'Dyed';
                      const dyedVal = parseFloat(group.dyedRate) || 0;
                      const hasDyedVal = dyedVal > 0;
                      const shrinkPct = isDyedSourced ? 0 : (group.shrinkPct || 0);

                      const widthOptions = getFabricMasterWidths(group.fabricQuality, group.width);
                      const selectedWidths = getSelectedWidthsForGroup(group, widthOptions);
                      const poWidthsForGroup = getPOWidthsForGroup(group);
                      const savedFilteredWidths = (!isConsumptionEditing && poWidthsForGroup.length > 0)
                        ? selectedWidths.filter(w => poWidthsForGroup.includes(w))
                        : selectedWidths;
                      const widthsToRender = (savedFilteredWidths.length > 0 ? savedFilteredWidths : selectedWidths).length > 0
                        ? (savedFilteredWidths.length > 0 ? savedFilteredWidths : selectedWidths)
                        : [''];

                      return group.rows.map((row, rIdx) => {
                        const isFirstRow = rIdx === 0;
                        const pcs = parseInt(row.pcs, 10) || 0;
                        const colorKey = (row.colorName || '').trim().toLowerCase();
                        const showRowPcs = primaryPcsGroupByColor.get(colorKey) === gIdx;
                        const pcsMeta = pcsCellMeta.get(`${gIdx}_${rIdx}`) || { skip: false, rowSpan: 1 };
                        const greigePerPc = hasDyedVal ? (isDyedSourced ? dyedVal : dyedVal * (1 + shrinkPct / 100)) : null;
                        const totalDyed = (hasDyedVal && pcs > 0) ? dyedVal * pcs : null;
                        const totalGreige = (greigePerPc !== null && pcs > 0) ? greigePerPc * pcs : null;

                        const renderArticleCell = isFirstRowOfArticle;
                        if (isFirstRowOfArticle) {
                          isFirstRowOfArticle = false;
                        }

                        return (
                          <tr
                            key={row.key || `${section.articleName}_${gIdx}_${rIdx}`}
                            data-bom-article-idx={sIdx}
                            style={{
                              verticalAlign: 'middle',
                              backgroundColor: '#ffffff',
                              borderTop: (sIdx > 0 && renderArticleCell)
                                ? '2px solid #64748b'
                                : (rIdx > 0 ? '1px solid #cbd5e1' : undefined)
                            }}
                          >
                            {/* 1. ARTICLE (Rowspan per entire article across all its fabrics) */}
                            {renderArticleCell && (
                              <td
                                rowSpan={section.totalRows}
                                style={{
                                  verticalAlign: 'top',
                                  padding: '10px 10px',
                                  backgroundColor: '#ffffff'
                                }}
                              >
                                <div className="d-flex align-items-center gap-2 mb-1">
                                  <span className="fs-5">{section.icon}</span>
                                  <div>
                                    <div className="fw-bold text-dark" style={{ fontSize: '13px', lineHeight: 1.2 }}>
                                      {section.articleName}
                                    </div>
                                    {section.articleCode && section.articleCode.toLowerCase() !== section.articleName.toLowerCase() && (
                                      <div className="text-muted text-uppercase" style={{ fontSize: '10px', letterSpacing: '0.03em' }}>
                                        {section.articleCode}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Toggle Buttons: [ Greige ] [ Dyed ] (Excel Style Segmented Control) */}
                                {isConsumptionEditing ? (
                                  <div
                                    className="d-inline-flex border"
                                    style={{
                                      borderColor: '#cbd5e1',
                                      borderRadius: '2px',
                                      overflow: 'hidden',
                                      backgroundColor: '#f8fafc'
                                    }}
                                  >
                                    <button
                                      type="button"
                                      style={{
                                        fontSize: '11px',
                                        fontWeight: section.sourcing !== 'Dyed' ? 700 : 500,
                                        padding: '2px 8px',
                                        border: 'none',
                                        backgroundColor: section.sourcing !== 'Dyed' ? '#2563eb' : '#ffffff',
                                        color: section.sourcing !== 'Dyed' ? '#ffffff' : '#64748b',
                                        cursor: 'pointer'
                                      }}
                                      onClick={() => handleToggleArticleSourcing(section.articleName, 'Greige')}
                                      title="Greige Fabric"
                                    >
                                      Greige
                                    </button>
                                    <button
                                      type="button"
                                      style={{
                                        fontSize: '11px',
                                        fontWeight: section.sourcing === 'Dyed' ? 700 : 500,
                                        padding: '2px 8px',
                                        border: 'none',
                                        borderLeft: '1px solid #cbd5e1',
                                        backgroundColor: section.sourcing === 'Dyed' ? '#2563eb' : '#ffffff',
                                        color: section.sourcing === 'Dyed' ? '#ffffff' : '#64748b',
                                        cursor: 'pointer'
                                      }}
                                      onClick={() => handleToggleArticleSourcing(section.articleName, 'Dyed')}
                                      title="Dyed Fabric"
                                    >
                                      Dyed
                                    </button>
                                  </div>
                                ) : (
                                  <span
                                    style={{
                                      fontSize: '11px',
                                      fontWeight: 600,
                                      padding: '2px 6px',
                                      borderRadius: '2px',
                                      backgroundColor: section.sourcing === 'Dyed' ? '#e0f2fe' : '#eef2ff',
                                      color: section.sourcing === 'Dyed' ? '#0369a1' : '#2563eb',
                                      border: section.sourcing === 'Dyed' ? '1px solid #bae6fd' : '1px solid #c7d2fe'
                                    }}
                                  >
                                    {section.sourcing === 'Dyed' ? 'Dyed' : 'Greige'}
                                  </span>
                                )}
                              </td>
                            )}

                            {/* 2. FABRIC (Rowspan per article-fabric requirement) */}
                            {isFirstRow && (
                              <td
                                rowSpan={group.rows.length}
                                style={{
                                  verticalAlign: 'top',
                                  padding: '10px 10px',
                                  backgroundColor: '#ffffff'
                                }}
                              >
                                <div className="fw-semibold text-dark" style={{ fontSize: '12.5px' }}>
                                  {group.fabricQuality || 'Grey Cotton Reyon'}
                                  {group.role && (
                                    <span
                                      className="ms-2"
                                      style={{
                                        fontSize: '10px',
                                        fontWeight: 600,
                                        padding: '1px 5px',
                                        borderRadius: '2px',
                                        backgroundColor: '#f1f5f9',
                                        color: '#475569',
                                        border: '1px solid #cbd5e1'
                                      }}
                                    >
                                      {autoCapitalizeWords(group.role)}
                                    </span>
                                  )}
                                </div>
                              </td>
                            )}

                            {/* 3. PROCESS (First Process & Fabric Colour per article colour) */}
                            <td style={{ padding: '6px 10px', backgroundColor: '#ffffff' }}>
                              {(() => {
                                const artMatch = (order?.articles || []).find(a => (a.name || '').trim().toLowerCase() === (group.articleName || '').trim().toLowerCase());
                                const fabMatch = (artMatch?.fabrics || []).find(f =>
                                  ((f.fabricQuality || f.fabricName || f.quality || '').trim().toLowerCase() === (group.fabricQuality || '').trim().toLowerCase()) &&
                                  (!group.role || (f.role || f.pieceLabel || 'Main').trim().toLowerCase() === (group.role || '').trim().toLowerCase())
                                ) || (artMatch?.fabrics || []).find(f =>
                                  (f.fabricQuality || f.fabricName || f.quality || '').trim().toLowerCase() === (group.fabricQuality || '').trim().toLowerCase()
                                ) || (artMatch?.fabrics || [])[0];
                                const colCfg = fabMatch?.colourConfigs?.[row.colorName]
                                  || Object.entries(fabMatch?.colourConfigs || {}).find(([k]) => k.trim().toLowerCase() === (row.colorName || '').trim().toLowerCase())?.[1]
                                  || null;
                                const proc = (colCfg?.process || row.process || fabMatch?.process || '').trim();
                                const fabCol = (colCfg?.colour || row.fabricColor || fabMatch?.color || fabMatch?.colorName || '').trim();
                                if (!proc && (!fabCol || fabCol.toLowerCase() === 'self')) {
                                  return <span className="text-muted">—</span>;
                                }
                                return (
                                  <div className="d-flex flex-column align-items-start gap-1">
                                    {proc && (
                                      <span
                                        style={{
                                          fontSize: '10.5px',
                                          fontWeight: 600,
                                          padding: '1px 6px',
                                          borderRadius: '4px',
                                          backgroundColor: '#eff6ff',
                                          color: '#1d4ed8',
                                          border: '1px solid #bfdbfe',
                                          whiteSpace: 'nowrap'
                                        }}
                                      >
                                        {proc}
                                      </span>
                                    )}
                                    {fabCol && fabCol.toLowerCase() !== 'self' && (
                                      <span className="text-dark fw-semibold d-inline-flex align-items-center gap-1" style={{ fontSize: '11px', whiteSpace: 'nowrap' }}>
                                        <span
                                          className="d-inline-block rounded-circle flex-shrink-0"
                                          style={{
                                            width: '7px',
                                            height: '7px',
                                            backgroundColor: resolveFabricColorHex(fabCol),
                                            border: '1px solid rgba(0,0,0,0.2)'
                                          }}
                                        />
                                        <span>{fabCol}</span>
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>

                            {/* 3b. COLOUR (Per row - placed after Process & before Width) */}
                            <td style={{ padding: '6px 10px', backgroundColor: '#ffffff' }}>
                              {(() => {
                                const bgHex = resolveFabricColorHex(row.colorName, row.colorHex);
                                const isLight = isLightHexColor(bgHex);
                                return (
                                  <span
                                    className="d-inline-flex align-items-center justify-content-center fw-semibold px-3 py-1 rounded-pill"
                                    style={{
                                      backgroundColor: bgHex,
                                      color: isLight ? '#0f172a' : '#ffffff',
                                      border: isLight ? '1px solid #cbd5e1' : '1px solid transparent',
                                      fontSize: '11.5px',
                                      whiteSpace: 'nowrap',
                                      minWidth: '68px'
                                    }}
                                  >
                                    {row.colorName}
                                  </span>
                                );
                              })()}
                            </td>

                            {/* 4. WIDTH (IN) - Multi-Select & Selection */}
                            {isFirstRow && (() => {
                              const groupKey = `${group.articleName}___${group.fabricQuality || ''}___${group.role || ''}`;
                              const groupData = {
                                articleName: group.articleName,
                                fabricQuality: group.fabricQuality,
                                role: group.role,
                                widthOptions: widthOptions
                              };
                              return (
                                <td
                                  rowSpan={group.rows.length}
                                  style={{
                                    verticalAlign: 'middle',
                                    textAlign: 'center',
                                    padding: '4px 6px',
                                    backgroundColor: '#ffffff',
                                    position: 'relative'
                                  }}
                                >
                                  <div className="d-flex flex-column align-items-center justify-content-center" style={{ gap: '4px' }}>
                                    {isConsumptionEditing ? (
                                      selectedWidths.length === 0 ? (
                                        <button
                                          type="button"
                                          className="btn btn-sm d-inline-flex align-items-center justify-content-between font-monospace"
                                          style={{
                                            minWidth: '68px',
                                            height: '28px',
                                            padding: '2px 8px',
                                            fontSize: '11px',
                                            fontWeight: 600,
                                            borderColor: activeWidthDropdownKey === groupKey ? '#1d4ed8' : '#cbd5e1',
                                            backgroundColor: '#f8fafc',
                                            color: '#64748b',
                                            borderRadius: '4px',
                                            cursor: 'pointer',
                                            boxShadow: activeWidthDropdownKey === groupKey ? '0 0 0 2px rgba(37, 99, 235, 0.2)' : 'none',
                                            borderWidth: '1.5px',
                                            borderStyle: 'dashed',
                                            gap: '6px'
                                          }}
                                          onClick={(e) => handleOpenWidthDropdown(e, groupKey, groupData)}
                                          title="Click to select widths"
                                        >
                                          <span>Select ▾</span>
                                        </button>
                                      ) : (
                                        selectedWidths.map((w) => {
                                          const currentPoWidths = getPOWidthsForGroup(group);
                                          const isPoW = currentPoWidths.includes(w);
                                          return (
                                            <div
                                              key={w}
                                              className="d-inline-flex align-items-center justify-content-between font-monospace fw-bold"
                                              style={{
                                                minWidth: '88px',
                                                height: '28px',
                                                padding: '2px 6px',
                                                fontSize: '12px',
                                                color: isPoW ? '#15803d' : '#334155',
                                                backgroundColor: isPoW ? '#dcfce7' : '#f8fafc',
                                                border: isPoW ? '1.5px solid #16a34a' : '1px solid #cbd5e1',
                                                borderRadius: '4px',
                                                gap: '5px'
                                              }}
                                            >
                                              <div className="d-inline-flex align-items-center gap-1.5">
                                                <input
                                                  type="checkbox"
                                                  className="form-check-input mt-0"
                                                  checked={isPoW}
                                                  onChange={(e) => {
                                                    e.stopPropagation();
                                                    handleSetPOWidthForGroup(group.articleName, group.fabricQuality, group.role, w);
                                                  }}
                                                  style={{ width: '13px', height: '13px', cursor: 'pointer', accentColor: '#16a34a' }}
                                                  title={isPoW ? `Selected ${w} for Dyeing / Printing PO (click to unselect)` : `Select ${w} for Dyeing / Printing PO`}
                                                />
                                                <span
                                                  style={{ cursor: 'pointer' }}
                                                  onClick={(e) => handleOpenWidthDropdown(e, groupKey, groupData)}
                                                  title="Click to change width"
                                                >
                                                  {w}
                                                </span>
                                              </div>
                                              <div className="d-flex align-items-center gap-1">
                                                <button
                                                  type="button"
                                                  className="btn p-0 border-0 bg-transparent text-primary"
                                                  style={{ fontSize: '10px', lineHeight: 1 }}
                                                  onClick={(e) => handleOpenWidthDropdown(e, groupKey, groupData)}
                                                  title="Open width options"
                                                >
                                                  <i className="ti ti-chevron-down" style={{ fontSize: '10px' }} />
                                                </button>
                                                <button
                                                  type="button"
                                                  className="btn p-0 border-0 bg-transparent text-danger d-inline-flex align-items-center justify-content-center"
                                                  style={{ width: '12px', height: '12px', lineHeight: 1 }}
                                                  title={`Remove ${w}`}
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleToggleGroupWidth(group.articleName, group.fabricQuality, group.role, w, widthOptions);
                                                  }}
                                                >
                                                  <i className="ti ti-x" style={{ fontSize: '10px', fontWeight: 'bold' }} />
                                                </button>
                                              </div>
                                            </div>
                                          );
                                        })
                                      )
                                    ) : (
                                      selectedWidths.length === 0 ? (
                                        <div
                                          className="d-inline-flex align-items-center justify-content-center font-monospace text-muted"
                                          style={{ minWidth: '58px', height: '26px', fontSize: '12px' }}
                                        >
                                          —
                                        </div>
                                      ) : (
                                        savedFilteredWidths.map((w) => {
                                          const currentPoWidths = getPOWidthsForGroup(group);
                                          const isPoW = currentPoWidths.includes(w);
                                          return (
                                            <div
                                              key={w}
                                              className="d-inline-flex align-items-center justify-content-center font-monospace gap-1"
                                              style={{
                                                minWidth: '64px',
                                                height: '26px',
                                                padding: '1px 6px',
                                                fontSize: '12px',
                                                fontWeight: isPoW ? 700 : 500,
                                                color: isPoW ? '#1d4ed8' : '#475569',
                                                backgroundColor: isPoW ? '#eff6ff' : '#f8fafc',
                                                border: isPoW ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                                                borderRadius: '2px'
                                              }}
                                              title={isPoW ? "Selected width for Print PO" : `Width option: ${w}`}
                                            >
                                              {isPoW && <i className="ti ti-circle-check-filled text-primary" style={{ fontSize: '11px' }} />}
                                              <span>{w}</span>
                                              {isPoW && (
                                                <span
                                                  className="badge bg-primary text-white"
                                                  style={{ fontSize: '8px', padding: '1px 3px', lineHeight: 1 }}
                                                >
                                                  PO
                                                </span>
                                              )}
                                            </div>
                                          );
                                        })
                                      )
                                    )}
                                  </div>

                                </td>
                              );
                            })()}

                            {/* 5. DYED (M/PC) */}
                            {isFirstRow && (
                              <td
                                rowSpan={group.rows.length}
                                style={{
                                  verticalAlign: 'middle',
                                  textAlign: 'center',
                                  padding: '4px 3px',
                                  backgroundColor: '#ffffff'
                                }}
                              >
                                <div className="d-flex flex-column align-items-center justify-content-center" style={{ gap: '4px' }}>
                                  {widthsToRender.map((w, wIdx) => {
                                    const rateKey = `${group.articleName}___${group.fabricQuality || ''}___${group.role || ''}___${w}`;
                                    const storedRate = widthDyedRates[rateKey];
                                    const displayVal = (storedRate !== undefined && storedRate !== null)
                                      ? storedRate
                                      : ((group.width === w && group.dyedRate !== undefined && group.dyedRate !== null && group.dyedRate !== 0 && group.dyedRate !== '')
                                        ? group.dyedRate
                                        : (w === '' && group.dyedRate !== undefined && group.dyedRate !== null && group.dyedRate !== 0 && group.dyedRate !== '' ? group.dyedRate : ''));

                                    return isConsumptionEditing ? (
                                      <input
                                        key={w || `dyed_${wIdx}`}
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        className="form-control form-control-sm text-center font-monospace"
                                        style={{
                                          width: '54px',
                                          height: '25px',
                                          border: '1.5px solid #2563eb',
                                          backgroundColor: '#ffffff',
                                          borderRadius: '2px',
                                          fontSize: '11.5px',
                                          fontWeight: 700,
                                          color: '#0f172a',
                                          padding: '1px 2px'
                                        }}
                                        placeholder="0.00"
                                        value={displayVal !== undefined && displayVal !== null ? displayVal : ''}
                                        onChange={(e) => handleUpdateWidthDyedRate(group.articleName, group.fabricQuality, group.role, w, e.target.value)}
                                        title={w ? `Dyed consumption for ${w} width` : 'Dyed consumption'}
                                      />
                                    ) : (
                                      <div
                                        key={w || `dyed_${wIdx}`}
                                        className="d-inline-flex align-items-center justify-content-center font-monospace"
                                        style={{
                                          minWidth: '68px',
                                          height: '26px',
                                          padding: '1px 6px',
                                          fontSize: '12px',
                                          fontWeight: 700,
                                          color: '#0f172a',
                                          backgroundColor: '#ffffff',
                                          border: '1.5px solid #bfdbfe',
                                          borderRadius: '2px'
                                        }}
                                      >
                                        {displayVal !== undefined && displayVal !== null && displayVal !== '' && parseFloat(displayVal) > 0
                                          ? parseFloat(displayVal).toFixed(2)
                                          : '—'}
                                      </div>
                                    );
                                  })}
                                </div>
                              </td>
                            )}

                            {/* 6. SHRINK % (Single box per fabric group) */}
                            {showShrinkColumn && isFirstRow && (
                              <td
                                rowSpan={group.rows.length}
                                style={{
                                  verticalAlign: 'middle',
                                  textAlign: 'center',
                                  padding: '4px 6px',
                                  backgroundColor: '#ffffff'
                                }}
                              >
                                <div className="d-flex justify-content-center align-items-center">
                                  {isDyedSourced ? (
                                    <span className="text-muted font-monospace" style={{ fontSize: '13px' }}>—</span>
                                  ) : (
                                    <div
                                      className="d-inline-flex align-items-center justify-content-center font-monospace fw-semibold"
                                      style={{
                                        minWidth: '46px',
                                        height: '25px',
                                        padding: '0 4px',
                                        borderRadius: '2px',
                                        backgroundColor: '#f8fafc',
                                        color: '#334155',
                                        border: '1px solid #cbd5e1',
                                        fontSize: '11.5px'
                                      }}
                                    >
                                      {group.shrinkPct ? `${group.shrinkPct}%` : '0%'}
                                    </div>
                                  )}
                                </div>
                              </td>
                            )}

                            {/* 7. GREIGE (M/PC) — single column entry per width */}
                            {showShrinkColumn && isFirstRow && (
                              <td
                                rowSpan={group.rows.length}
                                style={{
                                  verticalAlign: 'middle',
                                  padding: '4px 3px',
                                  textAlign: 'center',
                                  backgroundColor: '#ffffff'
                                }}
                              >
                                <div className="d-flex flex-column align-items-center justify-content-center" style={{ gap: '4px' }}>
                                  {widthsToRender.map((w, wIdx) => {
                                    if (isDyedSourced) {
                                      return (
                                        <div key={w || `greige_${wIdx}`} style={{ height: '25px', display: 'flex', alignItems: 'center' }}>
                                          <span className="text-muted font-monospace" style={{ fontSize: '13px' }}>—</span>
                                        </div>
                                      );
                                    }
                                    const rateKey = `${group.articleName}___${group.fabricQuality || ''}___${group.role || ''}___${w}`;
                                    const storedRate = widthDyedRates[rateKey];
                                    const wVal = (storedRate !== undefined && storedRate !== null && storedRate !== '')
                                      ? parseFloat(storedRate)
                                      : ((group.width === w && group.dyedRate) ? parseFloat(group.dyedRate) : (w === '' && group.dyedRate ? parseFloat(group.dyedRate) : 0));
                                    const wDyedVal = isNaN(wVal) ? 0 : wVal;
                                    const wGreigePerPc = wDyedVal > 0 ? (wDyedVal * (1 + shrinkPct / 100)) : 0;

                                    return (
                                      <div
                                        key={w || `greige_${wIdx}`}
                                        className="d-inline-flex align-items-center justify-content-center font-monospace"
                                        style={{
                                          minWidth: '50px',
                                          height: '25px',
                                          padding: '0 4px',
                                          borderRadius: '2px',
                                          backgroundColor: '#ffffff',
                                          color: '#0f172a',
                                          border: '1.5px solid #2563eb',
                                          fontSize: '11.5px',
                                          fontWeight: 700
                                        }}
                                        title={w ? `Greige per piece for ${w} width` : 'Greige per piece'}
                                      >
                                        {wGreigePerPc > 0 ? wGreigePerPc.toFixed(2) : '0.00'}
                                      </div>
                                    );
                                  })}
                                </div>
                              </td>
                            )}

                            {/* 8. PCS (Merged across consecutive rows of the same color; shown once per article+color) */}
                            {!pcsMeta.skip && (
                              <td
                                rowSpan={pcsMeta.rowSpan > 1 ? pcsMeta.rowSpan : undefined}
                                style={{
                                  padding: '4px 3px',
                                  textAlign: 'center',
                                  verticalAlign: 'middle',
                                  backgroundColor: '#ffffff'
                                }}
                              >
                                {(showRowPcs || pcsMeta.rowSpan > 1) ? (
                                  <div className="d-flex justify-content-center align-items-center">
                                    <div
                                      className="d-inline-flex align-items-center justify-content-center font-monospace fw-bold"
                                      style={{
                                        minWidth: '44px',
                                        height: '25px',
                                        padding: '0 4px',
                                        borderRadius: '2px',
                                        backgroundColor: '#ffffff',
                                        color: pcs > 0 ? '#0f172a' : '#94a3b8',
                                        border: '1px solid #cbd5e1',
                                        fontSize: '11.5px',
                                        userSelect: 'none'
                                      }}
                                      title="Ordered pieces"
                                    >
                                      {pcs > 0 ? pcs : '0'}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-muted small">—</span>
                                )}
                              </td>
                            )}

                            {/* 9. TOTAL DYED */}
                            <td
                              style={{
                                padding: '4px 3px',
                                textAlign: 'center',
                                backgroundColor: '#ffffff'
                              }}
                            >
                              <div className="d-flex flex-column align-items-center justify-content-center" style={{ gap: '4px' }}>
                                {widthsToRender.map((w, wIdx) => {
                                  const rateKey = `${group.articleName}___${group.fabricQuality || ''}___${group.role || ''}___${w}`;
                                  const storedRate = widthDyedRates[rateKey];
                                  const wVal = (storedRate !== undefined && storedRate !== null && storedRate !== '')
                                    ? parseFloat(storedRate)
                                    : ((group.width === w && group.dyedRate) ? parseFloat(group.dyedRate) : (w === '' && group.dyedRate ? parseFloat(group.dyedRate) : 0));
                                  const wDyedVal = isNaN(wVal) ? 0 : wVal;
                                  const wTotalDyed = (wDyedVal > 0 && pcs > 0) ? (wDyedVal * pcs) : 0;

                                  return (
                                    <div
                                      key={w || `totdyed_${wIdx}`}
                                      className="d-inline-flex align-items-center justify-content-center font-monospace"
                                      style={{
                                        minWidth: '58px',
                                        height: '25px',
                                        padding: '0 4px',
                                        borderRadius: '2px',
                                        backgroundColor: '#ffffff',
                                        color: '#0f172a',
                                        border: '1.5px solid #2563eb',
                                        fontSize: '11.5px',
                                        fontWeight: 700
                                      }}
                                      title={w ? `Total dyed for ${w} width` : 'Total dyed'}
                                    >
                                      {wTotalDyed > 0 ? `${wTotalDyed.toFixed(2)}m` : '0.00m'}
                                    </div>
                                  );
                                })}
                              </div>
                            </td>

                            {/* 10. TOTAL GREIGE */}
                            {showShrinkColumn && (
                              <td
                                style={{
                                  padding: '4px 3px',
                                  textAlign: 'center',
                                  backgroundColor: '#ffffff'
                                }}
                              >
                                <div className="d-flex flex-column align-items-center justify-content-center" style={{ gap: '4px' }}>
                                  {widthsToRender.map((w, wIdx) => {
                                    if (isDyedSourced) {
                                      return (
                                        <div key={w || `totgreige_${wIdx}`} style={{ height: '25px', display: 'flex', alignItems: 'center' }}>
                                          <span className="text-muted font-monospace" style={{ fontSize: '13px' }}>—</span>
                                        </div>
                                      );
                                    }
                                    const rateKey = `${group.articleName}___${group.fabricQuality || ''}___${group.role || ''}___${w}`;
                                    const storedRate = widthDyedRates[rateKey];
                                    const wVal = (storedRate !== undefined && storedRate !== null && storedRate !== '')
                                      ? parseFloat(storedRate)
                                      : ((group.width === w && group.dyedRate) ? parseFloat(group.dyedRate) : (w === '' && group.dyedRate ? parseFloat(group.dyedRate) : 0));
                                    const wDyedVal = isNaN(wVal) ? 0 : wVal;
                                    const wGreigePerPc = wDyedVal > 0 ? (wDyedVal * (1 + shrinkPct / 100)) : 0;
                                    const wTotalGreige = (wGreigePerPc > 0 && pcs > 0) ? (wGreigePerPc * pcs) : 0;

                                    return (
                                      <div
                                        key={w || `totgreige_${wIdx}`}
                                        className="d-inline-flex align-items-center justify-content-center font-monospace"
                                        style={{
                                          minWidth: '58px',
                                          height: '25px',
                                          padding: '0 4px',
                                          borderRadius: '2px',
                                          backgroundColor: '#ffffff',
                                          color: '#0f172a',
                                          border: '1.5px solid #2563eb',
                                          fontSize: '11.5px',
                                          fontWeight: 700
                                        }}
                                        title={w ? `Total greige for ${w} width` : 'Total greige'}
                                      >
                                        {wTotalGreige > 0 ? `${wTotalGreige.toFixed(2)}m` : '0.00m'}
                                      </div>
                                    );
                                  })}
                                </div>
                              </td>
                            )}

                            {/* 10b-2. RATE (₹/m) — moved next to Total Greige */}
                            {isFirstRow && (
                              <td
                                rowSpan={group.rows.length}
                                style={{
                                  verticalAlign: 'middle',
                                  textAlign: 'center',
                                  padding: '4px 3px',
                                  backgroundColor: '#ffffff'
                                }}
                              >
                                <div className="d-flex flex-column align-items-center justify-content-center" style={{ gap: '4px' }}>
                                  {widthsToRender.map((w, wIdx) => {
                                    const mRateKey = `${group.articleName}_${group.fabricQuality || ''}_${w}`;
                                    const fallbackMRateKey = `${group.fabricQuality || ''}_${w}`;
                                    const rawRateVal = customMarketRates[mRateKey] ?? customMarketRates[fallbackMRateKey] ?? '';
                                    const parsedRate = parseFloat(rawRateVal);

                                    return isConsumptionEditing ? (
                                      <input
                                        key={w || `rate_${wIdx}`}
                                        type="number"
                                        step="0.5"
                                        min="0"
                                        className="form-control form-control-sm text-center font-monospace no-spinner"
                                        style={{
                                          width: '46px',
                                          height: '25px',
                                          border: '1.5px solid #2563eb',
                                          backgroundColor: '#ffffff',
                                          borderRadius: '2px',
                                          fontSize: '11.5px',
                                          fontWeight: 700,
                                          color: '#0f172a',
                                          padding: '1px 2px'
                                        }}
                                        placeholder="0"
                                        value={rawRateVal}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          setCustomMarketRates((prev) => ({
                                            ...prev,
                                            [mRateKey]: val,
                                            [fallbackMRateKey]: val
                                          }));
                                        }}
                                        title={w ? `Rate per meter for ${w} width` : 'Rate per meter'}
                                      />
                                    ) : (
                                      <div
                                        key={w || `rate_${wIdx}`}
                                        className="d-inline-flex align-items-center justify-content-center font-monospace"
                                        style={{
                                          minWidth: '52px',
                                          height: '26px',
                                          padding: '1px 5px',
                                          borderRadius: '2px',
                                          backgroundColor: '#ffffff',
                                          color: '#0f172a',
                                          border: '1.5px solid #2563eb',
                                          fontSize: '12px',
                                          fontWeight: 700
                                        }}
                                      >
                                        {!isNaN(parsedRate) && parsedRate > 0 ? `₹${parsedRate.toFixed(2)}` : '—'}
                                      </div>
                                    );
                                  })}
                                </div>
                              </td>
                            )}

                            {/* 10c. AMOUNT (₹) = Rate × Dyed Average — one box per width */}
                            {isFirstRow && (
                              <td
                                rowSpan={group.rows.length}
                                style={{
                                  verticalAlign: 'middle',
                                  padding: '4px 3px',
                                  textAlign: 'center',
                                  backgroundColor: '#ffffff'
                                }}
                              >
                                <div className="d-flex flex-column align-items-center justify-content-center" style={{ gap: '4px' }}>
                                  {widthsToRender.map((w, wIdx) => {
                                    const rateKey = `${group.articleName}___${group.fabricQuality || ''}___${group.role || ''}___${w}`;
                                    const storedRate = widthDyedRates[rateKey];
                                    const wVal = (storedRate !== undefined && storedRate !== null && storedRate !== '')
                                      ? parseFloat(storedRate)
                                      : ((group.width === w && group.dyedRate) ? parseFloat(group.dyedRate) : (w === '' && group.dyedRate ? parseFloat(group.dyedRate) : 0));
                                    const wDyedVal = isNaN(wVal) ? 0 : wVal;

                                    const mRateKey = `${group.articleName}_${group.fabricQuality || ''}_${w}`;
                                    const fallbackMRateKey = `${group.fabricQuality || ''}_${w}`;
                                    const rawRateVal = customMarketRates[mRateKey] ?? customMarketRates[fallbackMRateKey] ?? '';
                                    const parsedRate = parseFloat(rawRateVal);
                                    const amountCost = (!isNaN(parsedRate) && parsedRate > 0 && wDyedVal > 0)
                                      ? (parsedRate * wDyedVal)
                                      : 0;

                                    return (
                                      <div
                                        key={w || `amt_${wIdx}`}
                                        className="d-inline-flex align-items-center justify-content-center font-monospace"
                                        style={{
                                          minWidth: '66px',
                                          height: isConsumptionEditing ? '25px' : '26px',
                                          padding: '0 4px',
                                          borderRadius: '2px',
                                          backgroundColor: amountCost > 0 ? '#f0fdf4' : '#ffffff',
                                          color: amountCost > 0 ? '#166534' : '#64748b',
                                          border: amountCost > 0 ? '1.5px solid #16a34a' : '1px solid #cbd5e1',
                                          fontSize: '11.5px',
                                          fontWeight: 700
                                        }}
                                        title={w ? `Amount (Rate × Dyed Avg) for ${w} width` : 'Amount (Rate × Dyed Avg)'}
                                      >
                                        {amountCost > 0
                                          ? `₹${amountCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                          : '₹0.00'}
                                      </div>
                                    );
                                  })}
                                </div>
                              </td>
                            )}

                            {/* 10. AMOUNT (₹) */}
                          </tr>
                        );
                      });
                    });
                  })}

                </tbody>
              </table>
            </div>

            {/* Visual half-cut cue & Show More + Edit button row */}
            {!isConsumptionEditing && (
              <div
                className="position-relative d-flex flex-wrap align-items-center justify-content-between gap-2 px-4 py-2.5 bg-white"
                style={{
                  marginTop: (!showAllConsumptionArticles && articleSections.length > 2) ? '-14px' : '0',
                  paddingTop: (!showAllConsumptionArticles && articleSections.length > 2) ? '16px' : '10px',
                  background: (!showAllConsumptionArticles && articleSections.length > 2)
                    ? 'linear-gradient(to bottom, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0.95) 45%, #ffffff 100%)'
                    : '#ffffff',
                  borderTop: (showAllConsumptionArticles || articleSections.length <= 2) ? '1px solid #e2e8f0' : 'none',
                  zIndex: 5
                }}
              >
                <div>
                  {articleSections.length > 2 && (
                    <button
                      type="button"
                      className="btn btn-sm px-3.5 py-1 fw-semibold d-inline-flex align-items-center gap-1.5 shadow-xs"
                      style={{
                        color: '#2e37a4',
                        borderColor: '#c7d2fe',
                        backgroundColor: '#eef2ff',
                        borderWidth: '1px',
                        borderStyle: 'solid',
                        borderRadius: '20px',
                        fontSize: '12px'
                      }}
                      onClick={() => setShowAllConsumptionArticles((prev) => !prev)}
                    >
                      <i className={`ti ti-chevron-${showAllConsumptionArticles ? 'up' : 'down'} fs-14`}></i>
                      <span>
                        {showAllConsumptionArticles
                          ? 'Show Less'
                          : `Show More (${articleSections.length - 2} more)`}
                      </span>
                    </button>
                  )}
                </div>
                {!isConsumptionEditing && (
                  <button
                    type="button"
                    className="btn btn-sm px-3.5 py-1.5 fw-semibold d-inline-flex align-items-center gap-1.5"
                    style={{
                      color: '#2563eb',
                      borderColor: '#bfdbfe',
                      backgroundColor: '#ffffff',
                      borderWidth: '1px',
                      borderStyle: 'solid',
                      borderRadius: '4px',
                      fontSize: '13px'
                    }}
                    onClick={() => {
                      captureConsumptionSnapshot();
                      setIsConsumptionEditing(true);
                    }}
                    title="Edit Fabric Colour & Consumption"
                  >
                    <i className="ti ti-edit fs-5"></i>
                    <span>Edit</span>
                  </button>
                )}
              </div>
            )}

            {/* Single-line Summary & Edit Mode Actions Bar */}
            <div
              className="d-flex flex-wrap align-items-center justify-content-between gap-2.5 p-2.5 px-4 bg-light"
              style={{ borderTop: '1px solid #cbd5e1' }}
            >
              <div className="d-flex flex-wrap align-items-center gap-3 fs-12 text-secondary">
                <span className="fw-bold text-dark">
                  <i className="ti ti-list-check me-1 text-primary"></i>
                  {articleSections.length} Article{articleSections.length === 1 ? '' : 's'}
                </span>
                <span>&bull;</span>
                <span>
                  Total Dyed:{' '}
                  <strong className="text-primary font-monospace">
                    {(consumptionRows || []).reduce((s, r) => s + ((parseFloat(r.dyedRate) || 0) * (parseInt(r.pcs, 10) || 0)), 0).toFixed(2)} m
                  </strong>
                </span>
                {showShrinkColumn && (
                  <>
                    <span>&bull;</span>
                    <span>
                      Total Greige:{' '}
                      <strong className="text-dark font-monospace">
                        {(consumptionRows || []).reduce((s, r) => {
                          const gk = `${r.articleName}___${r.fabricQuality}___${r.role}`;
                          const sk = `${r.articleName}_${r.fabricQuality}`;
                          const src = (articleSourcing[gk] || articleSourcing[sk] || r.source || 'Greige').toLowerCase();
                          if (src.includes('dyed')) return s;
                          const sh = getFabricMasterShrinkage(r.fabricQuality);
                          const dr = parseFloat(r.dyedRate) || 0;
                          const pcs = parseInt(r.pcs, 10) || 0;
                          return s + (dr * (1 + sh / 100) * pcs);
                        }, 0).toFixed(2)} m
                      </strong>
                    </span>
                  </>
                )}
              </div>
              {isConsumptionEditing && (
                <div className="d-flex align-items-center gap-2.5">
                  <button
                    type="button"
                    className="btn btn-outline-secondary px-3.5 py-1.5 fw-semibold bg-white"
                    style={{ borderColor: '#cbd5e1', color: '#475569', fontSize: '13px', borderRadius: '4px' }}
                    onClick={() => {
                      handleCancelConsumption();
                      setIsConsumptionEditing(false);
                    }}
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    className="btn px-4 py-1.5 fw-semibold text-white d-flex align-items-center gap-2"
                    style={{
                      backgroundColor: '#2563eb',
                      borderColor: '#2563eb',
                      borderWidth: '1px',
                      borderStyle: 'solid',
                      borderRadius: '4px',
                      fontSize: '13px'
                    }}
                    onClick={handleSaveConsumption}
                  >
                    <i className="ti ti-device-floppy fs-5"></i>
                    <span>Save</span>
                  </button>
                </div>
              )}
            </div>

            {/* Total Fabric Required Summary Card (Strictly Fabric & Width alongside Total Dyed & Total Greige) */}
            {(() => {
              const summaryMap = new Map();
              (consumptionRows || []).forEach(r => {
                const qName = (r.fabricQuality || '').trim();
                const pcs = parseInt(r.pcs, 10) || 0;
                if (!qName || pcs <= 0) return;

                const groupKey = `${r.articleName}___${r.fabricQuality}___${r.role}`;
                const poWidths = groupPoWidths[groupKey];
                const selWidths = groupSelectedWidths[groupKey];
                const poList = Array.isArray(poWidths)
                  ? poWidths.filter(w => w && w !== '—')
                  : (typeof poWidths === 'string' && poWidths && poWidths !== '—' ? [poWidths] : []);
                const selList = Array.isArray(selWidths)
                  ? selWidths.filter(w => w && w !== '—')
                  : [];
                const activeWidths = poList.length > 0
                  ? poList
                  : (selList.length > 0 ? selList : (r.width && r.width !== '—' ? [r.width] : []));
                if (activeWidths.length === 0) return;

                const sourcingKey = `${r.articleName}_${r.fabricQuality}`;
                const artSourcing = (articleSourcing[groupKey] || articleSourcing[sourcingKey] || r.source || 'Greige').toLowerCase();
                const isDyed = artSourcing.includes('dyed');
                const shrink = isDyed ? 0 : getFabricMasterShrinkage(qName);

                activeWidths.forEach(resolvedWidth => {
                  const rateKey = `${groupKey}___${resolvedWidth === '—' ? '' : resolvedWidth}`;
                  const storedRate = widthDyedRates[rateKey];
                  const dyedRate = (storedRate !== undefined && storedRate !== null && storedRate !== '')
                    ? (parseFloat(storedRate) || 0)
                    : (parseFloat(r.dyedRate) || parseFloat(r.dyedPerPiece) || 0);

                  const greigeRate = isDyed ? 0 : (dyedRate * (1 + shrink / 100));
                  const totalDyed = dyedRate * pcs;
                  const totalGreige = isDyed ? 0 : (greigeRate * pcs);

                  const normWidth = String(resolvedWidth || '').replace(/"/g, '').trim().toLowerCase();
                  const mapKey = `${qName.toLowerCase()}___${normWidth}`;
                  if (!summaryMap.has(mapKey)) {
                    summaryMap.set(mapKey, {
                      quality: qName,
                      width: resolvedWidth,
                      totalDyed: 0,
                      totalGreige: 0
                    });
                  }
                  const entry = summaryMap.get(mapKey);
                  entry.totalDyed += totalDyed;
                  entry.totalGreige += totalGreige;
                });
              });
              const detailRows = Array.from(summaryMap.values());
              if (detailRows.length === 0) return null;
              const grandGreige = detailRows.reduce((s, x) => s + x.totalGreige, 0);
              const grandDyed = detailRows.reduce((s, x) => s + x.totalDyed, 0);
              return (
                <div className="p-3 px-4 border-top bg-light" style={{ borderColor: '#e2e8f0' }}>
                  <div className="mb-2">
                    <h6 className="fw-bold text-dark mb-0 fs-14">Total Fabric Required</h6>
                    <small className="text-muted fs-11">Total Dyed &amp; Total Greige quantities by Fabric &amp; Width</small>
                  </div>
                  <div className="table-responsive rounded-3 border bg-white">
                    <table className="table table-sm align-middle mb-0 fs-12">
                      <thead className="table-light">
                        <tr>
                          <th className="py-2 px-3">Fabric</th>
                          <th className="py-2 px-3 text-center">Width</th>
                          <th className="py-2 px-3 text-end">Total Dyed (mts)</th>
                          <th className="py-2 px-3 text-end">Total Greige (mts)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailRows.map((sr, sIdx) => (
                          <tr key={sIdx}>
                            <td className="px-3 fw-bold text-dark">{sr.quality}</td>
                            <td className="px-3 text-center font-monospace fw-semibold">
                              {sr.width && sr.width !== '—' ? (String(sr.width).includes('"') ? sr.width : `${sr.width}"`) : '—'}
                            </td>
                            <td className="px-3 text-end font-monospace fw-bold text-primary">{sr.totalDyed.toFixed(2)} mts</td>
                            <td className="px-3 text-end font-monospace fw-bold">{sr.totalGreige > 0 ? `${sr.totalGreige.toFixed(2)} mts` : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}

            {/* Section 8 Intelligent Costing & Rate Calculation Breakdown */}
            {showRateCalculation && (
              <div className="p-4 border-top" style={{ backgroundColor: '#f8fafc' }}>
                <div className="d-flex align-items-center justify-content-between mb-3">
                  <div className="d-flex align-items-center gap-2">
                    <span className="badge bg-primary-subtle text-primary p-2 rounded-2">
                      <i className="ti ti-chart-arrows fs-5"></i>
                    </span>
                    <div>
                      <h6 className="fw-bold text-dark mb-0 fs-15">Fabric Rate Calculation &amp; Procurement Costing</h6>
                      <small className="text-muted">Market Rate, Fabric Cost per Garment &amp; Margin Optimization Engine</small>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-close"
                    onClick={() => setShowRateCalculation(false)}
                    title="Close breakdown"
                  ></button>
                </div>

                {/* Rates table with ALL width calculations */}
                <div className="table-responsive rounded-3 border bg-white mb-3 shadow-2xs">
                  <table className="table table-sm align-middle mb-0" style={{ fontSize: '13px' }}>
                    <thead className="bg-light">
                      <tr>
                        <th className="py-2.5 px-3">Article</th>
                        <th className="py-2.5 px-3">Fabric Quality</th>
                        <th className="py-2.5 px-3 text-center">Width</th>
                        <th className="py-2.5 px-3 text-center">Sourcing Path</th>
                        <th className="py-2.5 px-3 text-end">Market Rate (₹/m)</th>
                        <th className="py-2.5 px-3 text-end">Total Metres</th>
                        <th className="py-2.5 px-3 text-end">Est. Fabric Cost</th>
                        <th className="py-2.5 px-3 text-end">Cost / Garment</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rateCalculations.map((rc, idx) => {
                        const isNewArticle = idx > 0 && rateCalculations[idx - 1].articleName !== rc.articleName;
                        const isFirstInArticle = idx === 0 || isNewArticle;

                        return (
                          <tr
                            key={idx}
                            style={{
                              backgroundColor: rc.isSelected ? '#ffffff' : '#fcfcfd',
                              borderTop: isNewArticle ? '2px solid #cbd5e1' : undefined
                            }}
                          >
                            <td className="py-2.5 px-3 fw-bold text-dark" style={{ width: '130px' }}>
                              <span className="me-1.5">{rc.articleIcon}</span>
                              <span>{rc.articleName}</span>
                            </td>
                            <td className="py-2.5 px-3 fw-semibold text-dark">
                              <span>{rc.fabricName}</span>
                              {rc.role && (
                                <span className="badge bg-light text-muted border ms-1.5" style={{ fontSize: '10px' }}>
                                  {rc.role}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <div className="d-inline-flex align-items-center gap-1.5">
                                <span className="fw-bold font-monospace">{rc.width}</span>
                                {rc.isSelected ? (
                                  <span
                                    className="badge rounded-pill fw-semibold px-2 py-0.5 text-white shadow-2xs"
                                    style={{ backgroundColor: '#2e37a4', fontSize: '10px' }}
                                  >
                                    Selected
                                  </span>
                                ) : (
                                  <span
                                    className="badge rounded-pill fw-medium px-2 py-0.5 bg-light text-muted border"
                                    style={{ fontSize: '10px' }}
                                  >
                                    Alternative
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className={`badge ${rc.isDyed ? 'bg-success-subtle text-success' : 'bg-warning-subtle text-warning-emphasis'} px-2 py-1`}>
                                {rc.isDyed ? 'Dyed / Stock' : 'Greige + Dyeing'}
                              </span>
                            </td>
                            <td className="py-1.5 px-2 text-end" style={{ width: '145px' }}>
                              <div
                                className="input-group input-group-sm ms-auto rounded-2 overflow-hidden shadow-2xs"
                                style={{
                                  maxWidth: '135px',
                                  border: '1.5px solid #cbd5e1',
                                  backgroundColor: '#ffffff'
                                }}
                              >
                                <span
                                  className="input-group-text px-2 py-0 bg-light text-dark fw-bold border-0"
                                  style={{ fontSize: '12.5px', color: '#334155' }}
                                >
                                  ₹
                                </span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min="0"
                                  className="form-control form-control-sm text-end fw-bold font-monospace bg-white border-0 ps-1 pe-2 shadow-none"
                                  style={{ fontSize: '13px', height: '32px', color: '#0f172a' }}
                                  placeholder="0.00"
                                  value={customMarketRates[rc.rateKey] ?? customMarketRates[`${rc.fabricName}_${rc.width}`] ?? ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setCustomMarketRates(prev => ({
                                      ...prev,
                                      [rc.rateKey]: val,
                                      [`${rc.fabricName}_${rc.width}`]: val
                                    }));
                                  }}
                                />
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-end font-monospace fw-semibold">
                              {rc.totalMetres.toFixed(1)}m
                            </td>
                            <td className={`py-2.5 px-3 text-end font-monospace fw-bold ${rc.isSelected ? 'text-dark' : 'text-secondary'}`}>
                              {rc.totalCost > 0
                                ? `₹${rc.totalCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                : '₹0.00'}
                            </td>
                            <td
                              className="py-2.5 px-3 text-end font-monospace fw-semibold"
                              style={{ color: rc.isSelected ? '#2e37a4' : '#64748b' }}
                            >
                              {rc.costPerGarment > 0 ? `₹${rc.costPerGarment.toFixed(2)}` : '₹0.00'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-light fw-bold">
                      <tr>
                        <td colSpan={5} className="py-2.5 px-3 text-dark">
                          Total Order Procurement Cost (Active Selected Widths)
                        </td>
                        <td className="py-2.5 px-3 text-end font-monospace">{rateTotals.totalMetres.toFixed(1)}m</td>
                        <td className="py-2.5 px-3 text-end font-monospace text-success fs-14">
                          ₹{rateTotals.totalCost > 0 ? rateTotals.totalCost.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '0.00'}
                        </td>
                        <td className="py-2.5 px-3 text-end font-monospace text-primary">
                          Avg ₹{rateTotals.totalCost > 0 && rateTotals.totalPcs > 0 ? (rateTotals.totalCost / rateTotals.totalPcs).toFixed(2) : '0.00'}/pc
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </div>



          {/* =========================================================================
       * 11. ACCESSORIES BOM CARD
       * ========================================================================= */}
          <div
            className="card border-0 shadow-sm rounded-4 bg-white"
            style={{
              border: '1px solid #e2e8f0',
              padding: '24px',
              marginBottom: '24px',
              borderRadius: '14px',
              backgroundColor: '#ffffff'
            }}
          >
            {/* Header with Theme Diamond Icon */}
            <div className="d-flex align-items-center justify-content-between flex-wrap" style={{ gap: '14px', marginBottom: '20px' }}>
              <div className="d-flex align-items-center" style={{ gap: '14px' }}>
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center text-white shadow-sm flex-shrink-0"
                  style={{ width: '38px', height: '38px', minWidth: '38px', backgroundColor: '#2e37a4', borderRadius: '10px' }}
                >
                  <i className="ti ti-diamond" style={{ fontSize: '18px', lineHeight: 1 }}></i>
                </div>
                <div>
                  <h6 className="fw-bold text-dark mb-0" style={{ fontSize: '16px' }}>
                    Accessories BOM &mdash; {bomCustomerName}
                  </h6>
                  <div className="text-muted small" style={{ fontSize: '12px', marginTop: '2px' }}>
                    Select accessories for each article
                  </div>
                </div>
              </div>

              {/* Customer selector pills if order has multiple customers */}
              {order?.customerOrders && order.customerOrders.length > 1 && (
                <div className="d-flex align-items-center gap-1.5">
                  {order.customerOrders.map((co, cIdx) => (
                    <button
                      key={cIdx}
                      type="button"
                      className="btn btn-xs rounded-2 fw-semibold px-2.5 py-1"
                      style={{
                        fontSize: '11.5px',
                        backgroundColor: bomCustomerName === co.customerName ? '#2e37a4' : '#f8fafc',
                        color: bomCustomerName === co.customerName ? '#ffffff' : '#475569',
                        border: '1px solid',
                        borderColor: bomCustomerName === co.customerName ? '#2e37a4' : '#e2e8f0'
                      }}
                      onClick={() => setSelectedBomCustomer(co.customerName)}
                    >
                      {co.customerName}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 1. Category Buttons Grid (Multi-Select Enabled) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                gap: '12px',
                marginBottom: '24px'
              }}
            >
              {ACCESSORY_CATEGORIES.map((cat) => {
                const isActive = selectedCategories.some(cid => matchesCategory(cid, cat.id));

                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={`btn rounded-3 d-flex flex-column align-items-center justify-content-center p-2 transition-all shadow-xs position-relative ${isActive ? 'fw-bold' : ''}`}
                    style={{
                      width: '100%',
                      height: '76px',
                      backgroundColor: isActive ? '#eef2ff' : '#ffffff',
                      borderColor: isActive ? '#2e37a4' : '#e2e8f0',
                      borderWidth: isActive ? '2px' : '1px',
                      borderStyle: 'solid',
                      color: isActive ? '#2e37a4' : '#475569',
                      boxShadow: isActive ? '0 2px 8px rgba(46, 55, 164, 0.15)' : 'none',
                      cursor: 'pointer'
                    }}
                    onClick={() => {
                      setSelectedCategories(prev => {
                        const already = prev.some(cid => matchesCategory(cid, cat.id));
                        const next = already
                          ? prev.filter(cid => !matchesCategory(cid, cat.id))
                          : [...prev, cat.id];
                        setActiveCategory(next.length > 0 ? next[next.length - 1] : '');
                        return next;
                      });
                    }}
                  >
                    {isActive && (
                      <span
                        className="position-absolute d-inline-flex align-items-center justify-content-center rounded-circle"
                        style={{
                          top: '5px',
                          right: '5px',
                          width: '16px',
                          height: '16px',
                          backgroundColor: '#2e37a4',
                          color: '#ffffff',
                          fontSize: '10px'
                        }}
                      >
                        <i className="ti ti-check"></i>
                      </span>
                    )}
                    <div
                      className="rounded-circle d-flex align-items-center justify-content-center mb-1"
                      style={{
                        width: '28px',
                        height: '28px',
                        backgroundColor: isActive ? '#2e37a4' : cat.bgColor,
                        color: isActive ? '#ffffff' : cat.iconColor
                      }}
                    >
                      <i className={cat.icon} style={{ fontSize: '14px' }}></i>
                    </div>
                    <span style={{ fontSize: '12px', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden', maxWidth: '100%' }}>
                      {cat.name}
                    </span>
                  </button>
                );
              })}

              {/* + New Accessory Master Quick Link */}
              <button
                type="button"
                className="btn rounded-3 d-flex flex-column align-items-center justify-content-center p-2 transition-all shadow-xs"
                style={{
                  width: '100%',
                  height: '76px',
                  backgroundColor: '#f8fafc',
                  borderColor: '#2e37a4',
                  borderWidth: '1.5px',
                  borderStyle: 'dashed',
                  color: '#2e37a4',
                  cursor: 'pointer'
                }}
                onClick={() => setShowNewAccessoryModal(true)}
                title="Add new accessory directly to Accessories Master"
              >
                <div
                  className="rounded-circle d-flex align-items-center justify-content-center mb-1"
                  style={{
                    width: '28px',
                    height: '28px',
                    backgroundColor: '#eef2ff',
                    color: '#2e37a4'
                  }}
                >
                  <i className="ti ti-plus" style={{ fontSize: '15px' }}></i>
                </div>
                <span style={{ fontSize: '12px', fontWeight: 600, whiteSpace: 'nowrap' }}>
                  + New
                </span>
              </button>
            </div>

            {/* 2. Active Categories Action Bar & Quick Varieties (Multi-Select) */}
            {activeCategoryObjs.length > 0 ? (
              <div className="position-relative mb-4">
                {activeCategoryObjs.map((catObj) => (
                  <div key={catObj.id} className="mb-3">
                    <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-2 mt-2">
                      <div className="d-flex align-items-center gap-2">
                        <div
                          className="rounded-circle d-flex align-items-center justify-content-center"
                          style={{ width: '26px', height: '26px', minWidth: '26px', backgroundColor: '#eef2ff', color: '#2563eb' }}
                        >
                          <i className={catObj.icon} style={{ fontSize: '14px' }}></i>
                        </div>
                        <span className="fw-bold text-dark" style={{ fontSize: '14.5px' }}>
                          {catObj.name}
                        </span>
                        <span className="text-muted" style={{ fontSize: '12.5px' }}>
                          {(catObj?.varieties?.length > 0) ? '— click a variety to add:' : ''}
                        </span>
                      </div>
                    </div>

                    <div className="position-relative d-flex flex-wrap align-items-center" style={{ gap: '8px' }}>
                      {(catObj?.varieties || []).length === 0 ? (
                        <div className="text-muted small py-2 px-3 rounded-3 d-flex align-items-center gap-2" style={{ backgroundColor: '#f8fafc', border: '1px dashed #cbd5e1', color: '#64748b', fontSize: '13px' }}>
                          <i className="ti ti-info-circle text-primary" style={{ fontSize: '16px' }}></i>
                          <span>No accessories added in <strong>{catObj?.name} Master</strong> yet. Add items in Accessories Master to select them here.</span>
                        </div>
                      ) : (
                        (catObj?.varieties || []).map((v, vIdx) => (
                          <button
                            key={vIdx}
                            type="button"
                            className="btn btn-sm d-inline-flex align-items-center gap-1.5 rounded-pill shadow-xs transition-all"
                            style={{
                              fontSize: '12.5px',
                              fontWeight: 600,
                              padding: '5px 14px',
                              backgroundColor: '#ffffff',
                              borderColor: '#bfdbfe',
                              borderWidth: '1.5px',
                              borderStyle: 'solid',
                              color: '#2563eb',
                              cursor: 'pointer'
                            }}
                            onClick={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              const containerRect = e.currentTarget.closest('.position-relative')?.parentElement?.getBoundingClientRect() || e.currentTarget.parentElement.getBoundingClientRect();
                              const existingCount = addedAccessories.filter(
                                a => matchesCategory(a.category, catObj.id) && (a.varietyName || '').toLowerCase() === v.name.toLowerCase()
                              ).length;
                              setPopoverState({
                                catId: catObj.id,
                                varName: v.name,
                                count: existingCount > 0 ? String(existingCount) : '',
                                existingCount,
                                x: rect.left - containerRect.left,
                                y: rect.bottom - containerRect.top + 6
                              });
                            }}
                            title={`Add ${v.name}`}
                          >
                            <i className="ti ti-plus" style={{ fontSize: '12px', fontWeight: 'bold' }}></i>
                            <span>{v.name}</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                ))}

                {/* How many to add? Popover */}
                {popoverState && (
                  <div
                    className="position-absolute bg-white rounded-3 shadow-lg p-3"
                    style={{
                      zIndex: 1050,
                      width: '230px',
                      top: `${popoverState.y}px`,
                      left: `${Math.max(0, popoverState.x)}px`,
                      border: '1.5px solid #cbd5e1',
                      boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15)'
                    }}
                  >
                    <div className="fw-bold text-dark small mb-2 text-center" style={{ fontSize: '13px' }}>
                      How many to add?
                    </div>
                    <div className="mb-2">
                      <input
                        type="number"
                        min="1"
                        max="100"
                        autoFocus
                        className="form-control form-control-sm text-center fw-bold"
                        style={{ fontSize: '13px', borderRadius: '6px' }}
                        placeholder="0"
                        value={popoverState.count ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          const { catId, varName, existingCount = 0 } = popoverState;
                          setPopoverState(prev => (prev ? { ...prev, count: val } : null));
                          if (popoverTimerRef.current) clearTimeout(popoverTimerRef.current);
                          const qty = parseInt(val, 10);
                          if (qty >= 1 && qty <= 100) {
                            const toAdd = existingCount > 0 ? Math.max(0, qty - existingCount) : qty;
                            popoverTimerRef.current = setTimeout(() => {
                              if (toAdd > 0) {
                                handleAddMultipleAccessories(catId, varName, toAdd);
                              }
                              setPopoverState(null);
                            }, 450);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (popoverTimerRef.current) clearTimeout(popoverTimerRef.current);
                            const qty = parseInt(popoverState.count, 10);
                            if (!qty || qty < 1) return;
                            const existingCount = popoverState.existingCount || 0;
                            const toAdd = existingCount > 0 ? Math.max(0, qty - existingCount) : qty;
                            if (toAdd > 0) {
                              handleAddMultipleAccessories(popoverState.catId, popoverState.varName, toAdd);
                            }
                            setPopoverState(null);
                          } else if (e.key === 'Escape') {
                            if (popoverTimerRef.current) clearTimeout(popoverTimerRef.current);
                            setPopoverState(null);
                          }
                        }}
                      />
                    </div>
                    <div className="text-center">
                      <button
                        type="button"
                        className="btn btn-sm btn-link text-muted p-0 text-decoration-none"
                        style={{ fontSize: '12px' }}
                        onClick={() => {
                          if (popoverTimerRef.current) clearTimeout(popoverTimerRef.current);
                          setPopoverState(null);
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-muted small py-2.5 px-3 rounded-3 d-flex align-items-center gap-2 mb-4" style={{ backgroundColor: '#f8fafc', border: '1px dashed #cbd5e1', color: '#64748b', fontSize: '12.5px' }}>
                <i className="ti ti-hand-click text-primary" style={{ fontSize: '15px' }}></i>
                <span>Click one or more categories above (e.g. <strong>Buttons, Lace, Tassels, Thread</strong>) to select and configure varieties.</span>
              </div>
            )}

            {/* 4. Configured Accessories List or Empty State */}
            {selectedCategories.length > 0 && (() => {
              let categoryItems = addedAccessories.filter(item =>
                selectedCategories.some(cid => matchesCategory(item.category, cid))
              );

              if (accessorySearchQuery && accessorySearchQuery.trim()) {
                const q = accessorySearchQuery.toLowerCase().trim();
                categoryItems = categoryItems.filter(item =>
                  (item.varietyName && item.varietyName.toLowerCase().includes(q)) ||
                  (item.category && item.category.toLowerCase().includes(q)) ||
                  (item.placement && item.placement.toLowerCase().includes(q))
                );
              }

              if (categoryItems.length === 0) {
                return (
                  <div
                    className="rounded-3 p-4 text-center my-3"
                    style={{
                      border: '1.5px dashed #cbd5e1',
                      backgroundColor: '#f8fafc',
                      color: '#64748b'
                    }}
                  >
                    <div className="small fw-medium">
                      {activeCategoryObj
                        ? `No ${activeCategoryObj.name} configured for ${selectedBomArticle} yet. Click a variety above to add for ${selectedBomArticle}.`
                        : `No accessories configured for ${selectedBomArticle} yet. Click a category above (e.g. Buttons, Lace, Tassels) to add.`}
                    </div>
                  </div>
                );
              }

              return (
                <div className="d-flex flex-column gap-3 mb-4">
                  {categoryItems.map((item) => {
                    const isEditing = Boolean(editingAccessoryIds[item.id]);
                    const selectedArticles = getCardSelectedArticles(item);

                    return (
                      <div
                        key={item.id}
                        className="bg-white shadow-xs"
                        style={{
                          border: isEditing ? '1.5px solid #818cf8' : '1px solid #e2e8f0',
                          borderRadius: '12px',
                          padding: '18px 20px',
                          backgroundColor: '#ffffff',
                          marginBottom: '20px',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                        }}
                      >
                        {/* Header with Title */}
                        <div className="d-flex align-items-center justify-content-between flex-wrap" style={{ gap: '12px', marginBottom: '14px', paddingBottom: '12px', borderBottom: '1px solid #f1f5f9' }}>
                          <div className="d-flex align-items-center gap-2">
                            <span className="fw-bold text-dark" style={{ fontSize: '15px' }}>
                              {item.varietyName || item.category || 'Accessory'}
                            </span>
                            <span
                              className="badge rounded-pill px-2.5 py-0.5 fw-bold"
                              style={{ fontSize: '11px', backgroundColor: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe' }}
                            >
                              #{item.configIndex || item.instanceNum || 1}
                            </span>
                            <span className="badge rounded-2 px-2 py-0.5 fw-semibold" style={{ fontSize: '11.5px', backgroundColor: '#f8fafc', color: '#475569', border: '1px solid #e2e8f0' }}>
                              {item.unit || (['Lace', 'Thread', 'Dori', 'Elastic'].some(k => matchesCategory(k, item.category)) ? 'Meter' : 'Piece')}
                            </span>
                            {item.category && item.varietyName && item.category.toLowerCase() !== item.varietyName.toLowerCase() && (
                              <span className="text-muted" style={{ fontSize: '12px' }}>
                                ({item.category})
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Article Selector Toggle Pills inside card */}
                        <div className="d-flex align-items-center flex-wrap gap-2 mb-3">
                          <span className="text-muted fw-semibold me-1" style={{ fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            Apply to:
                          </span>
                          {orderArticles.length === 0 ? (
                            <span className="text-muted fs-12 fst-italic">No articles selected in this order yet.</span>
                          ) : orderArticles.map((art) => {
                            const isSelected = selectedArticles.some(a => a.toLowerCase() === (art.name || '').toLowerCase());
                            const isBottom = /pant|plazo|palazzo|pajama|salwar|bottom|trouser/i.test(art.name || '');
                            return (
                              <button
                                key={art.name}
                                type="button"
                                className="btn btn-sm d-inline-flex align-items-center gap-1.5 px-3 py-1 rounded-pill fw-semibold transition-all"
                                style={{
                                  fontSize: '12px',
                                  backgroundColor: isSelected ? '#2563eb' : '#ffffff',
                                  color: isSelected ? '#ffffff' : '#475569',
                                  border: isSelected ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                                  boxShadow: isSelected ? '0 1px 3px rgba(37, 99, 235, 0.2)' : 'none',
                                  cursor: 'pointer'
                                }}
                                onClick={() => {
                                  handleToggleCardArticle(item.id, art.name);
                                }}
                                title={isSelected ? `Click to remove ${art.name}` : `Click to include ${art.name}`}
                              >
                                <span>{art.icon || (isBottom ? '👖' : '👘')}</span>
                                <span>{art.name}</span>
                                <i className={isSelected ? "ti ti-check" : "ti ti-plus"} style={{ fontSize: '11px', fontWeight: 'bold' }}></i>
                              </button>
                            );
                          })}
                        </div>

                        {/* Category-Specific Table Layout */}
                        <div>
                          {(() => {
                            const itemCatObj = ACCESSORY_CATEGORIES.find(c => matchesCategory(c.id, item.category)) || activeCategoryObj || ACCESSORY_CATEGORIES[0];
                            return renderCategoryCardTable(itemCatObj, item, selectedArticles, isEditing);
                          })()}
                        </div>

                        {/* Card Bottom Actions: Edit/Save & Delete (Neatly at bottom right) */}
                        <div className="d-flex align-items-center justify-content-end gap-2 mt-3 pt-2.5" style={{ borderTop: '1px solid #f1f5f9' }}>
                          {isEditing ? (
                            <button
                              type="button"
                              className="btn btn-sm text-white rounded-2 px-3.5 py-1.5 fw-semibold d-inline-flex align-items-center gap-1.5 shadow-xs"
                              style={{ backgroundColor: '#2563eb', borderColor: '#2563eb', fontSize: '12.5px' }}
                              onClick={() => handleSaveItem(item)}
                            >
                              <i className="ti ti-device-floppy" style={{ fontSize: '15px' }}></i>
                              <span>Save</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm rounded-2 px-3.5 py-1.5 fw-semibold d-inline-flex align-items-center gap-1.5 shadow-xs transition-all"
                              style={{ color: '#2563eb', borderColor: '#bfdbfe', backgroundColor: '#eff6ff', fontSize: '12.5px' }}
                              onClick={() => setEditingAccessoryIds(prev => ({ ...prev, [item.id]: true }))}
                              title="Edit Accessory"
                            >
                              <i className="ti ti-edit" style={{ fontSize: '14px' }}></i>
                              <span>Edit</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-link text-danger p-1 text-decoration-none"
                            onClick={() => handleDeleteItem(item.id)}
                            title="Delete accessory"
                          >
                            <i className="ti ti-trash" style={{ fontSize: '16px' }}></i>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>



          {/* =========================================================================
       * BOTTOM ACTION BUTTONS ROW (No background card, clean direct buttons)
       * ========================================================================= */}
          <div className="d-flex align-items-center gap-3 my-4 flex-wrap">
            <button
              type="button"
              className="btn rounded-3 px-4 py-2.5 fw-semibold d-inline-flex align-items-center gap-2 shadow-xs transition-all"
              style={{
                backgroundColor: '#ffffff',
                border: '1.5px solid #cbd5e1',
                color: '#334155',
                fontSize: '13.5px'
              }}
              onClick={() => handleSaveFullOrder('Draft')}
            >
              <i className="ti ti-file-text" style={{ fontSize: '16px', color: '#64748b' }}></i>
              <span>Save as Draft</span>
            </button>

            <button
              type="button"
              className="btn text-white rounded-3 px-4 py-2.5 fw-semibold d-inline-flex align-items-center gap-2 shadow-sm transition-all"
              style={{
                backgroundColor: '#2e37a4',
                border: '1.5px solid #2e37a4',
                fontSize: '13.5px',
                boxShadow: '0 4px 12px rgba(46, 55, 164, 0.25)'
              }}
              onClick={() => handleSaveFullOrder('Saved')}
            >
              <i className="ti ti-device-floppy" style={{ fontSize: '16px' }}></i>
              <span>Save Order</span>
            </button>

            <button
              type="button"
              className="btn rounded-3 px-4 py-2.5 fw-semibold d-inline-flex align-items-center gap-1.5 shadow-xs transition-all"
              style={{
                backgroundColor: '#ffffff',
                border: '1.5px solid #fecaca',
                color: '#dc2626',
                fontSize: '13.5px'
              }}
              onClick={onBack}
            >
              <i className="ti ti-x" style={{ fontSize: '15px' }}></i>
              <span>Cancel</span>
            </button>


          </div>

          {/* =========================================================================
       * ORDER HISTORY CARD (Matching Image 2)
       * ========================================================================= */}
          <div
            className="card border-0 shadow-sm rounded-4 p-4 mb-4 bg-white"
            style={{ border: '1px solid #e2e8f0' }}
          >
            <h5 className="fw-bold text-dark mb-2" style={{ fontSize: '16px' }}>
              History
            </h5>
            <hr className="my-2" style={{ borderColor: '#e2e8f0' }} />

            <div className="d-flex flex-column gap-2 mt-2">
              {orderHistory.map((h, hIdx) => (
                <div key={hIdx} className="d-flex align-items-start gap-2 text-secondary" style={{ fontSize: '13px' }}>
                  <span style={{ color: '#d97706', fontSize: '16px', lineHeight: '18px' }}>&bull;</span>
                  <span>
                    <strong>{h.dateFormatted || formatDateWithTime(h.date)}</strong> &mdash; {h.text}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Global Rock-Solid Fixed Dropdown Menu for Fabric Widths */}
          {isConsumptionEditing && activeWidthDropdownKey && activeWidthGroupData && (() => {
            const selectedWidths = getSelectedWidthsForGroup(
              {
                articleName: activeWidthGroupData.articleName,
                fabricQuality: activeWidthGroupData.fabricQuality,
                role: activeWidthGroupData.role
              },
              activeWidthGroupData.widthOptions
            );
            const currentPoWidths = getPOWidthsForGroup(
              {
                articleName: activeWidthGroupData.articleName,
                fabricQuality: activeWidthGroupData.fabricQuality,
                role: activeWidthGroupData.role
              }
            );

            return (
              <>
                {/* Full-screen invisible backdrop to dismiss on click outside */}
                <div
                  style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    zIndex: 9998,
                    backgroundColor: 'transparent'
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveWidthDropdownKey(null);
                    setWidthDropdownPos(null);
                    setActiveWidthGroupData(null);
                  }}
                />

                {/* Dropdown Menu Container (Root-level z-index 9999, completely independent of table rows) */}
                <div
                  className="card shadow-lg"
                  style={{
                    position: 'fixed',
                    top: widthDropdownPos ? `${widthDropdownPos.top}px` : '50%',
                    left: widthDropdownPos ? `${widthDropdownPos.left}px` : '50%',
                    transform: widthDropdownPos ? 'translateX(-50%)' : 'translate(-50%, -50%)',
                    minWidth: '240px',
                    maxWidth: '280px',
                    zIndex: 9999,
                    borderRadius: '12px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    padding: '0',
                    overflow: 'hidden',
                    textAlign: 'left',
                    boxShadow: '0 16px 36px -4px rgba(15, 23, 42, 0.22), 0 6px 16px -4px rgba(15, 23, 42, 0.12)'
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Dropdown Header */}
                  <div
                    className="d-flex align-items-center justify-content-between px-3 py-2.5 border-bottom"
                    style={{ backgroundColor: '#f8fafc', borderColor: '#e2e8f0' }}
                  >
                    <div className="d-flex align-items-center gap-2">
                      <span
                        className="rounded-circle d-inline-flex align-items-center justify-content-center text-white"
                        style={{ width: '22px', height: '22px', backgroundColor: '#2e37a4', fontSize: '11px' }}
                      >
                        <i className="ti ti-ruler-2"></i>
                      </span>
                      <div>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a', lineHeight: 1.2 }}>
                          Select Widths
                        </div>
                        <div style={{ fontSize: '10.5px', color: '#64748b' }}>
                          {selectedWidths.length > 0 ? `${selectedWidths.length} in table | PO: ${currentPoWidths.length > 0 ? currentPoWidths.join(', ') : '—'}` : 'Choose fabric widths'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-light rounded-circle p-0 d-flex align-items-center justify-content-center"
                      style={{ width: '24px', height: '24px', color: '#64748b' }}
                      onClick={() => {
                        setActiveWidthDropdownKey(null);
                        setWidthDropdownPos(null);
                        setActiveWidthGroupData(null);
                      }}
                      aria-label="Close"
                    >
                      <i className="ti ti-x" style={{ fontSize: '11px' }}></i>
                    </button>
                  </div>

                  {/* Width Options List (Multi-Select in Edit Mode + PO Selector) */}
                  <div style={{ maxHeight: '230px', overflowY: 'auto', padding: '8px' }}>
                    <div className="d-flex flex-column gap-1.5">
                      {(activeWidthGroupData.widthOptions || []).map(opt => {
                        const isSelected = selectedWidths.includes(opt);
                        const isPoW = currentPoWidths.includes(opt);
                        return (
                          <div
                            key={opt}
                            role="button"
                            tabIndex={0}
                            className="d-flex align-items-center justify-content-between px-3 py-2 rounded-3 transition-all"
                            style={{
                              cursor: 'pointer',
                              userSelect: 'none',
                              backgroundColor: isPoW ? '#eff6ff' : isSelected ? '#f8fafc' : '#ffffff',
                              border: isPoW ? '1.5px solid #2563eb' : isSelected ? '1px solid #93c5fd' : '1px solid #e2e8f0',
                              color: isSelected ? '#1e293b' : '#334155'
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleGroupWidth(
                                activeWidthGroupData.articleName,
                                activeWidthGroupData.fabricQuality,
                                activeWidthGroupData.role,
                                opt,
                                activeWidthGroupData.widthOptions
                              );
                            }}
                            onMouseEnter={(e) => {
                              if (!isPoW && !isSelected) {
                                e.currentTarget.style.backgroundColor = '#f1f5f9';
                                e.currentTarget.style.borderColor = '#cbd5e1';
                              }
                            }}
                            onMouseLeave={(e) => {
                              if (!isPoW && !isSelected) {
                                e.currentTarget.style.backgroundColor = '#ffffff';
                                e.currentTarget.style.borderColor = '#e2e8f0';
                              }
                            }}
                          >
                            <div className="d-flex align-items-center gap-2.5">
                              <span
                                className="rounded d-inline-flex align-items-center justify-content-center transition-all"
                                style={{
                                  width: '18px',
                                  height: '18px',
                                  fontSize: '11px',
                                  backgroundColor: isSelected ? '#2563eb' : '#ffffff',
                                  color: isSelected ? '#ffffff' : '#94a3b8',
                                  border: isSelected ? '1.5px solid #2563eb' : '1.5px solid #cbd5e1'
                                }}
                              >
                                {isSelected ? <i className="ti ti-check" style={{ strokeWidth: 3 }}></i> : null}
                              </span>
                              <span className="font-monospace fw-bold" style={{ fontSize: '13.5px' }}>
                                {opt}
                              </span>
                            </div>
                            <div>
                              {isSelected ? (
                                isPoW ? (
                                  <button
                                    type="button"
                                    className="badge rounded-pill fw-bold text-white shadow-xs border-0"
                                    style={{
                                      backgroundColor: '#16a34a',
                                      fontSize: '10px',
                                      padding: '4px 8px',
                                      cursor: 'pointer'
                                    }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleSetPOWidthForGroup(
                                        activeWidthGroupData.articleName,
                                        activeWidthGroupData.fabricQuality,
                                        activeWidthGroupData.role,
                                        opt
                                      );
                                    }}
                                    title="Click to remove from PO widths"
                                  >
                                    <i className="ti ti-circle-check-filled me-1"></i>Selected for PO
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-outline-primary py-0 px-2 font-monospace"
                                    style={{ fontSize: '10.5px', height: '22px', lineHeight: '20px' }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleSetPOWidthForGroup(
                                        activeWidthGroupData.articleName,
                                        activeWidthGroupData.fabricQuality,
                                        activeWidthGroupData.role,
                                        opt
                                      );
                                    }}
                                    title="Set this as the width for Print / Process PO"
                                  >
                                    Set for PO
                                  </button>
                                )
                              ) : (
                                <span className="text-muted" style={{ fontSize: '11px', fontWeight: 500 }}>
                                  + Add to table
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Clear / Reset Option */}
                    {selectedWidths.length > 0 && (
                      <div
                        role="button"
                        tabIndex={0}
                        className="d-flex align-items-center justify-content-center gap-1.5 px-2.5 py-1.5 rounded-2 mt-2 text-danger transition"
                        style={{
                          cursor: 'pointer',
                          userSelect: 'none',
                          fontSize: '11.5px',
                          fontWeight: 600,
                          backgroundColor: '#fff5f5',
                          border: '1px dashed #fecaca'
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          const k = `${activeWidthGroupData.articleName}___${activeWidthGroupData.fabricQuality || ''}___${activeWidthGroupData.role || ''}`;
                          setGroupSelectedWidths(prev => ({ ...prev, [k]: [] }));
                          handleSetPOWidthForGroup(
                            activeWidthGroupData.articleName,
                            activeWidthGroupData.fabricQuality,
                            activeWidthGroupData.role,
                            ''
                          );
                          setActiveWidthDropdownKey(null);
                          setWidthDropdownPos(null);
                          setActiveWidthGroupData(null);
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#fee2e2'; }}
                        onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '#fff5f5'; }}
                      >
                        <i className="ti ti-trash" style={{ fontSize: '12px' }} />
                        <span>Clear selection</span>
                      </div>
                    )}
                  </div>

                  {/* Footer with Done / Cancel */}
                  <div className="border-top p-2 px-2.5 bg-light d-flex align-items-center justify-content-between gap-2" style={{ borderTop: '1px solid #e2e8f0' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary px-3 py-1.5"
                      style={{ fontSize: '12px', fontWeight: 600, borderRadius: '8px' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveWidthDropdownKey(null);
                        setWidthDropdownPos(null);
                        setActiveWidthGroupData(null);
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm text-white px-4 py-1.5 fw-semibold shadow-xs flex-grow-1"
                      style={{ backgroundColor: '#2e37a4', borderRadius: '8px', fontSize: '12.5px' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveWidthDropdownKey(null);
                        setWidthDropdownPos(null);
                        setActiveWidthGroupData(null);
                      }}
                    >
                      Done
                    </button>
                  </div>
                </div>
              </>
            );
          })()}

          {/* 7 Accessory Purchase Order Generation Modals */}
          {activePOModalCategory === 'TASSEL' ? (
            <TasselPOModal
              isOpen={true}
              onClose={() => setActivePOModalCategory(null)}
              order={order}
              vendors={vendorsList}
              addedAccessories={addedAccessories}
              allocatedGarments={allocatedGarments}
              onSavePO={handleSaveAccessoryPO}
            />
          ) : activePOModalCategory === 'THREAD' ? (
            <ThreadPOModal
              isOpen={true}
              onClose={() => setActivePOModalCategory(null)}
              order={order}
              vendors={vendorsList}
              addedAccessories={addedAccessories}
              allocatedGarments={allocatedGarments}
              onSavePO={handleSaveAccessoryPO}
            />
          ) : activePOModalCategory ? (
            <GenericAccessoryPOModal
              isOpen={true}
              onClose={() => setActivePOModalCategory(null)}
              order={order}
              categoryKey={activePOModalCategory}
              vendors={vendorsList}
              addedAccessories={addedAccessories}
              allocatedGarments={allocatedGarments}
              onSavePO={handleSaveAccessoryPO}
            />
          ) : null}

          {/* Add New Category Modal (Linked directly to Accessories Master) */}
          {showNewCategoryModal && (
            <div
              className="modal show d-block"
              style={{ backgroundColor: 'rgba(15, 23, 42, 0.55)', zIndex: 1060 }}
              onClick={(e) => {
                if (e.target === e.currentTarget) setShowNewCategoryModal(false);
              }}
            >
              <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '420px', width: '100%' }}>
                <div className="modal-content shadow-lg border-0 rounded-4 bg-white overflow-hidden">
                  <div className="modal-header border-bottom py-3 px-4 d-flex justify-content-between align-items-center bg-white">
                    <h5 className="modal-title fw-bold text-dark mb-0 fs-16">
                      Add New Accessory Category
                    </h5>
                    <button
                      type="button"
                      className="btn-close shadow-none"
                      onClick={() => setShowNewCategoryModal(false)}
                      aria-label="Close"
                    ></button>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean = autoCapitalizeWords(newCategoryName.trim());
                      if (!clean) {
                        setNewCategoryError('Please enter a category name.');
                        return;
                      }
                      const duplicate = ACCESSORY_CATEGORIES.some(
                        (c) => matchesCategory(c.id, clean) || matchesCategory(c.name, clean)
                      );
                      if (duplicate) {
                        setNewCategoryError(`Category "${clean}" already exists.`);
                        return;
                      }
                      const updatedCats = saveCustomAccessoryCategory({
                        name: clean,
                        defaultUnit: newCategoryUnit
                      });
                      setCustomAccessoryCategories(updatedCats);
                      setActiveCategory(clean);
                      setSelectedCategories(prev => prev.some(cid => matchesCategory(cid, clean)) ? prev : [...prev, clean]);
                      setShowNewCategoryModal(false);
                    }}
                  >
                    <div className="modal-body p-4">
                      <div className="mb-3">
                        <label className="form-label fw-semibold text-dark small mb-1.5">
                          Category Name <span className="text-danger">*</span>
                        </label>
                        <input
                          type="text"
                          className={`form-control ${newCategoryError ? 'is-invalid' : ''}`}
                          placeholder="e.g. Piping, Patch, Mirror, Stone"
                          value={newCategoryName}
                          autoFocus
                          onChange={(e) => {
                            setNewCategoryName(e.target.value);
                            if (newCategoryError) setNewCategoryError('');
                          }}
                          style={{ height: '42px', borderRadius: '8px' }}
                        />
                        {newCategoryError && (
                          <div className="invalid-feedback d-block small mt-1">{newCategoryError}</div>
                        )}
                      </div>
                      <div>
                        <label className="form-label fw-semibold text-dark small mb-1.5">
                          Default Unit
                        </label>
                        <select
                          className="form-select"
                          value={newCategoryUnit}
                          onChange={(e) => setNewCategoryUnit(e.target.value)}
                          style={{ height: '42px', borderRadius: '8px' }}
                        >
                          <option value="PIECE">Piece</option>
                          <option value="PCS">Pcs</option>
                          <option value="METER">Meter</option>
                          <option value="GRAM">Gram</option>
                          <option value="PACK">Pack</option>
                        </select>
                      </div>
                    </div>
                    <div className="modal-footer border-top py-3 px-4 d-flex justify-content-end gap-2 bg-light">
                      <button
                        type="button"
                        className="btn btn-light border rounded-3 px-3 fw-medium"
                        onClick={() => setShowNewCategoryModal(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary rounded-3 px-4 fw-semibold"
                      >
                        <i className="ti ti-plus me-1"></i> Add Category
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </div>
          )}

          {/* Inline Accessories Master Modal */}
          {showNewAccessoryModal && (
            <AccessoriesMasterView
              isInline={true}
              initialCategory={activeCategory || undefined}
              onSaveInline={(newAcc) => {
                setMasterAccessories(getStoredAccessoriesMaster());
                if (newAcc?.category) {
                  setActiveCategory(newAcc.category);
                  setSelectedCategories(prev => prev.some(cid => matchesCategory(cid, newAcc.category)) ? prev : [...prev, newAcc.category]);
                }
                setShowNewAccessoryModal(false);
              }}
              onCloseInline={() => setShowNewAccessoryModal(false)}
            />
          )}

          {/* Sample Collection Checklist (Listed after Accessories Section) */}
          {order?.id && (() => {
            const chk = order.sampleChecklist || createEmptyChecklist();
            const done = isChecklistComplete(chk);
            const saveChk = (patch) => {
              const next = { ...chk, ...patch };
              updateOrderSampleChecklist(order.id, next);
            };
            return (
              <div className="card border-0 shadow-sm rounded-4 mt-4 bg-white">
                <div className="card-header bg-white border-bottom py-3 d-flex justify-content-between align-items-center">
                  <div>
                    <h6 className="fw-bold text-dark mb-0">
                      <i className="ti ti-clipboard-check text-primary me-2"></i>
                      Sample Collection Checklist (Merchandiser)
                    </h6>
                    <small className="text-muted">Appears in Daily To-Do List until both items are completed.</small>
                  </div>
                  <span className={`badge ${done ? 'bg-success-subtle text-success' : 'bg-warning-subtle text-warning'} px-3 py-2`}>
                    {done ? 'Checklist Completed' : 'Pending in To-Do'}
                  </span>
                </div>
                <div className="card-body p-4">
                  <div className="row g-4">
                    <div className="col-md-6">
                      <label className="form-label fw-semibold fs-13">
                        1. Have you collected the dye/print matching fabrics for all the colours?
                      </label>
                      <div className="d-flex gap-2 mb-2">
                        {['Yes', 'Not applicable'].map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            className={`btn btn-sm rounded-3 px-3 ${chk.dyePrintFabricsStatus === opt ? 'btn-success' : 'btn-outline-secondary'}`}
                            onClick={() => saveChk({ dyePrintFabricsStatus: opt })}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="Remark (text box)..."
                        value={chk.dyePrintFabricsRemark || ''}
                        onChange={(e) => saveChk({ dyePrintFabricsRemark: e.target.value })}
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label fw-semibold fs-13">
                        2. Have you collected the thread details of all the embroidery / handwork / tassels if any?
                      </label>
                      <div className="d-flex gap-2 mb-2">
                        {['Yes', 'Not applicable'].map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            className={`btn btn-sm rounded-3 px-3 ${chk.threadDetailsStatus === opt ? 'btn-success' : 'btn-outline-secondary'}`}
                            onClick={() => saveChk({ threadDetailsStatus: opt })}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="Remark (text box)..."
                        value={chk.threadDetailsRemark || ''}
                        onChange={(e) => saveChk({ threadDetailsRemark: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </>
      )}

      {openAccColorDropdown && (
        <div
          className="position-fixed bg-white border rounded-3 shadow-lg p-2"
          style={{
            top: `${openAccColorDropdown.top}px`,
            left: `${openAccColorDropdown.left}px`,
            width: '240px',
            zIndex: 2050,
            borderColor: '#cbd5e1'
          }}
          onClick={(e) => e.stopPropagation()}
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
                data-ignore-unsaved="true"
                className="form-control form-control-sm fs-12"
                style={{ paddingLeft: '28px' }}
                placeholder="Search colour..."
                value={accColorSearch}
                onChange={(e) => setAccColorSearch(e.target.value)}
                autoFocus
              />
            </div>
            {!openAccColorDropdown.hideAddButton && (
              <button
                type="button"
                onClick={() => {
                  setAccColorModalTarget({
                    itemId: openAccColorDropdown.itemId,
                    article: openAccColorDropdown.article,
                    rIdx: openAccColorDropdown.rIdx,
                    field: openAccColorDropdown.field || 'accessoryColor'
                  });
                  setOpenAccColorDropdown(null);
                }}
                className="btn btn-sm text-white px-2.5 py-1 fs-12 fw-bold flex-shrink-0"
                style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                title="Add new colour to Color Master"
              >
                +
              </button>
            )}
          </div>
          <div style={{ maxHeight: '185px', overflowY: 'auto' }} className="d-flex flex-column gap-1">
            {(() => {
              const q = accColorSearch.trim().toLowerCase();
              const choices = openAccColorDropdown.choices || [];
              const filtered = q ? choices.filter(c => c.toLowerCase().includes(q)) : choices;
              if (filtered.length === 0) {
                return (
                  <div className="text-muted fs-11 text-center py-2">
                    No colours found. Click <strong>+</strong> to add in Color Master.
                  </div>
                );
              }
              return filtered.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    handleUpdateCardRowField(
                      openAccColorDropdown.itemId,
                      openAccColorDropdown.article,
                      openAccColorDropdown.rIdx,
                      openAccColorDropdown.field || 'accessoryColor',
                      opt
                    );
                    setOpenAccColorDropdown(null);
                    setAccColorSearch('');
                  }}
                  className="btn btn-sm btn-light bg-transparent border-0 text-start justify-content-start d-flex align-items-center gap-2 fs-12 fw-semibold py-1.5 px-2 w-100"
                >
                  <span
                    className="rounded-circle d-inline-block flex-shrink-0"
                    style={{
                      width: '10px',
                      height: '10px',
                      backgroundColor: getAccColorHex(opt),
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

      {accColorModalTarget && (
        <AddColorModal
          initialColor={null}
          colors={getStoredColorsMaster()}
          isModalEditMode={true}
          onToggleEditMode={() => { }}
          onSave={(savedColor) => {
            if (!savedColor) return;
            const cleanHex = (savedColor.hex || savedColor.hexCode || '#000000').toUpperCase().trim();
            const cleanName = String(savedColor.name || '').trim();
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
              active: true
            };
            const updatedList = existingMatch
              ? existingList.map((c) => (c.id === existingMatch.id ? colorObj : c))
              : [colorObj, ...existingList];
            setStoredColorsMaster(updatedList);
            setMasterColorsList(updatedList);
            handleUpdateCardRowField(
              accColorModalTarget.itemId,
              accColorModalTarget.article,
              accColorModalTarget.rIdx,
              accColorModalTarget.field || 'accessoryColor',
              cleanName
            );
            setAccColorModalTarget(null);
          }}
          onClose={() => setAccColorModalTarget(null)}
        />
      )}

      {showDetailBackConfirm && (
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
                  setShowDetailBackConfirm(false);
                  setHasDetailUnsavedChanges(false);
                  clearAllDirty();
                  if (onBack) onBack();
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn text-white px-3 fw-semibold fs-13"
                style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                onClick={() => {
                  setShowDetailBackConfirm(false);
                  setHasDetailUnsavedChanges(false);
                  clearAllDirty();
                  handleSaveFullOrder(order?.status === 'Draft' ? 'Draft' : 'Saved');
                }}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
