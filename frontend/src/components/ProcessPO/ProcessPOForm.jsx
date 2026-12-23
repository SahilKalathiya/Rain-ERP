import React, { useState, useEffect } from 'react';
import { initialVendors } from '../../data/procurementData';
import { initialArticles, getStoredColorsMaster, getStoredData } from '../../data/salesOrderData';
import { vendorMatchesType, getVendorTypes } from '../../utils/vendorUtils';
import VendorMasterView from '../Procurement/VendorMasterView';
import FabricMasterView from '../Procurement/FabricMasterView';
import AddColorModal from '../Procurement/AddColorModal';

/**
 * ProcessPOForm - Production-ready implementation of PDF Section 3 & 12.1
 * Features:
 * - Master-driven: Fabric, Color, Article, Width directly rendered from system masters
 * - Zero pre-filled defaults on new creation: clean, empty inputs by default
 * - Section titles without 1, 2, 3 numerical prefixes
 * - Modern, executive Style Scope redesign (Single Garment vs Multi-Style Set Combo)
 * - Fixed generous column widths (min-width 1440px): eliminates all squishing/truncation
 * - Strict Workflow Locking: locked read-only when Challan is generated or PO is dispatched
 */
export default function ProcessPOForm({
  initialPO,
  onSave,
  onCancel,
  onBack,
  readOnlyDefault = false,
  onCreateChallan,
  onPrintPO,
  challans = []
}) {
  const handleExit = () => {
    if (onCancel) onCancel();
    else if (onBack) onBack();
  };
  const isEditingExisting = Boolean(initialPO && initialPO.id);

  // Workflow Locking: PO is only locked once fully Sent to Vendor or Completed (Partially Dispatched remains editable for pending widths/items)
  const isLocked = Boolean(
    initialPO && (
      initialPO.is_locked ||
      initialPO.status === 'Sent to Vendor' ||
      initialPO.status === 'Completed'
    )
  );

  const [isReadOnly, setIsReadOnly] = useState(readOnlyDefault || isLocked);
  const [editingSection, setEditingSection] = useState((readOnlyDefault || initialPO || isLocked) ? null : 'all');

  // Starting Direction Choice
  const [startDirection, setStartDirection] = useState('style');

  // Dynamic Sales Orders (Loaded strictly from system's real Sales Orders)
  const buildOrderItems = (o, storedPOs, shouldCombine) => {
    const items = [];
    if (!Array.isArray(o.fabricConsumptions)) return items;
    // Group by fabric + color + width (when shouldCombine is true), or keep articles separate
    const groupsMap = new Map();

    o.fabricConsumptions.forEach((fc, idx) => {
      const artName = String(fc.article || fc.articleName || '').trim();
      const fabName = String(fc.fabricQuality || fc.fabricName || '').trim();
      const roleName = String(fc.role || '').trim();
      const srcMap = o.articleSourcing && typeof o.articleSourcing === 'object' ? o.articleSourcing : {};
      const sourcingMode =
        srcMap[`${artName}___${fabName}___${roleName}`] ||
        srcMap[`${artName}___${fabName}___`] ||
        srcMap[`${artName}_${fabName}`] ||
        srcMap[artName] ||
        fc.source ||
        'Greige';
      const isDyedSourced = String(sourcingMode).toLowerCase().includes('dyed');
      if (isDyedSourced) return;

      let req = parseFloat(
        fc.totalFabricMeters ||
        fc.requiredMeters ||
        fc.totalGreige ||
        fc.orderQty ||
        fc.totalDyed ||
        fc.meters ||
        0
      );

      const rec = parseFloat(fc.receivedMeters || 0);

      let resolvedWidth = '';

      // 1. Check user's designated PO Width in groupPoWidths
      if (o.groupPoWidths && typeof o.groupPoWidths === 'object') {
        const kExact = `${artName}___${fabName}___${roleName}`;
        const kNoRole = `${artName}___${fabName}___`;
        const kAnyRole = Object.keys(o.groupPoWidths).find(k =>
          k.toLowerCase().startsWith(`${artName.toLowerCase()}___${fabName.toLowerCase()}`) ||
          k.toLowerCase().startsWith(`${artName.toLowerCase()}___`)
        );
        const pow = o.groupPoWidths[kExact] || o.groupPoWidths[kNoRole] || (kAnyRole ? o.groupPoWidths[kAnyRole] : null);
        if (Array.isArray(pow)) {
          const valid = pow.filter(w => w && w !== '—' && w !== '-');
          if (valid.length > 0) resolvedWidth = valid.join(', ');
        } else if (pow && pow !== '—' && pow !== '-') {
          resolvedWidth = String(pow);
        }
      }

      // 2. Check fc.poWidth or fc.width or fc.selectedWidth
      if (!resolvedWidth) {
        if (fc.poWidth && fc.poWidth !== '—' && fc.poWidth !== '-') {
          resolvedWidth = String(fc.poWidth);
        } else if (fc.width && fc.width !== '—' && fc.width !== '-') {
          resolvedWidth = String(fc.width);
        } else if (fc.selectedWidth && fc.selectedWidth !== '—' && fc.selectedWidth !== '-') {
          resolvedWidth = String(fc.selectedWidth);
        } else if (Array.isArray(fc.selectedWidths) && fc.selectedWidths.length === 1 && fc.selectedWidths[0] && fc.selectedWidths[0] !== '—') {
          resolvedWidth = String(fc.selectedWidths[0]);
        }
      }

      // 3. Check user's selected width in groupSelectedWidths (only auto-pick if single width is selected)
      if (!resolvedWidth && o.groupSelectedWidths && typeof o.groupSelectedWidths === 'object') {
        const kExact = `${artName}___${fabName}___${roleName}`;
        const kNoRole = `${artName}___${fabName}___`;
        const kAnyRole = Object.keys(o.groupSelectedWidths).find(k =>
          k.toLowerCase().startsWith(`${artName.toLowerCase()}___${fabName.toLowerCase()}`) ||
          k.toLowerCase().startsWith(`${artName.toLowerCase()}___`)
        );
        const gw = o.groupSelectedWidths[kExact] || o.groupSelectedWidths[kNoRole] || (kAnyRole ? o.groupSelectedWidths[kAnyRole] : null);
        if (Array.isArray(gw) && gw.length === 1 && gw[0] && gw[0] !== '—') {
          resolvedWidth = String(gw[0]);
        } else if (typeof gw === 'string' && gw && gw !== '—') {
          resolvedWidth = gw;
        }
      }

      if (!resolvedWidth && Array.isArray(o.articles)) {
        const artMatch = o.articles.find(a =>
          String(a.name || '').toLowerCase() === artName.toLowerCase()
        );
        if (artMatch) {
          const fabMatch = (artMatch.fabrics || []).find(f =>
            String(f.fabricQuality || f.fabricName || '').toLowerCase() === fabName.toLowerCase()
          ) || artMatch.fabrics?.[0];
          if (fabMatch && fabMatch.width) {
            resolvedWidth = String(fabMatch.width);
          }
        }
      }

      if (!resolvedWidth && o.widthDyedRates && typeof o.widthDyedRates === 'object') {
        const matchingKey = Object.keys(o.widthDyedRates).find(k =>
          k.toLowerCase().startsWith(`${artName.toLowerCase()}___`)
        );
        if (matchingKey) {
          const parts = matchingKey.split('___');
          if (parts.length >= 4 && parts[3]) {
            resolvedWidth = parts[3];
          }
        }
      }

      const cleanWidthStr = resolvedWidth ? resolvedWidth.replace(/"/g, '').trim() : '';
      const artMatchForFab = Array.isArray(o.articles)
        ? o.articles.find(a => String(a.name || '').trim().toLowerCase() === artName.toLowerCase())
        : null;
      const fabMatchForFab = artMatchForFab
        ? ((artMatchForFab.fabrics || []).find(f =>
          String(f.fabricQuality || f.fabricName || f.quality || '').trim().toLowerCase() === fabName.toLowerCase() &&
          (!roleName || String(f.role || f.pieceLabel || 'Main').trim().toLowerCase() === roleName.toLowerCase())
        ) ||
          (artMatchForFab.fabrics || []).find(f =>
            String(f.fabricQuality || f.fabricName || f.quality || '').trim().toLowerCase() === fabName.toLowerCase()
          ) ||
          artMatchForFab.fabrics?.[0])
        : null;

      const fabRoleColour = String(fabMatchForFab?.color || fabMatchForFab?.colorName || '').trim();
      const rawColName = String(fc.color || fc.colorName || '').trim();
      const colName = (fabRoleColour && fabRoleColour.toLowerCase() !== 'self') ? fabRoleColour : rawColName;
      const resolvedProcess = String(fc.process || fc.firstProcess || fabMatchForFab?.process || '').trim();
      const masterColMatch = (getStoredColorsMaster() || []).find(
        mc => (mc.name || '').trim().toLowerCase() === colName.toLowerCase()
      );
      const resolvedColorHex = masterColMatch?.hexCode || masterColMatch?.hex || fc.colorHex || '#cbd5e1';
      const itemStyle = fc.styleName || o.styleName || (styles[0] || '');

      // Composite grouping key: combine by fabric + color + width + process, or keep articles separate
      const groupKey = shouldCombine
        ? `${(fabName || '').toLowerCase().trim()}___${(colName || '').toLowerCase().trim()}___${cleanWidthStr}___${resolvedProcess.toLowerCase()}`
        : `${(artName || '').toLowerCase().trim()}___${(fabName || '').toLowerCase().trim()}___${(colName || '').toLowerCase().trim()}___${cleanWidthStr}___${resolvedProcess.toLowerCase()}___${idx}`;

      let currentPcs = parseInt(fc.pcs || fc.quantity_pieces || fc.totalPieces || fc.orderQty || 0, 10) || 0;
      if (currentPcs === 0 && Array.isArray(o.articles)) {
        const artMatch = o.articles.find(a => String(a.name || '').toLowerCase() === artName.toLowerCase());
        if (artMatch && (artMatch.totalPieces || artMatch.pieces || artMatch.quantity)) {
          currentPcs = parseInt(artMatch.totalPieces || artMatch.pieces || artMatch.quantity, 10) || 0;
        }
      }
      const storedFabricsList = getStoredData('raindrop_fabrics_v1', []) || [];
      const fqClean = String(fabName || '').toLowerCase().trim();
      const matchedFabMaster = fqClean
        ? storedFabricsList.find(f => {
            const q = String(f?.qualityName || f?.quality_name || f?.quality || f?.name || '').toLowerCase().trim();
            return q && (q === fqClean || fqClean.includes(q) || q.includes(fqClean));
          })
        : null;
      const masterFabShrinkRaw = matchedFabMaster
        ? (matchedFabMaster.defaultShrinkage ?? matchedFabMaster.shrinkage ?? matchedFabMaster.shrinkagePct ?? matchedFabMaster.maxShrinkage)
        : undefined;
      const rawShrink = (masterFabShrinkRaw !== undefined && masterFabShrinkRaw !== null && masterFabShrinkRaw !== '')
        ? masterFabShrinkRaw
        : (fc.shrinkPct ?? fc.shrinkage);
      const currentShrink = (rawShrink !== undefined && rawShrink !== null && rawShrink !== '' && !isNaN(parseFloat(rawShrink)))
        ? parseFloat(rawShrink)
        : 4.0;
      const isDyedSrc = isDyedSourced;
      const resolveDyedForWidth = (wRaw) => {
        if (!o.widthDyedRates || typeof o.widthDyedRates !== 'object') return 0;
        const wClean = String(wRaw || '').replace(/"/g, '').trim();
        if (!wClean) return 0;
        const candidates = [
          `${artName}___${fabName}___${roleName}___${wClean}`,
          `${artName}___${fabName}___${roleName}___${wClean}"`,
          `${artName}___${fabName}______${wClean}`,
          `${artName}___${fabName}______${wClean}"`
        ];
        for (const k of candidates) {
          if (o.widthDyedRates[k] !== undefined && o.widthDyedRates[k] !== '') {
            return parseFloat(o.widthDyedRates[k]) || 0;
          }
        }
        const fuzzyKey = Object.keys(o.widthDyedRates).find(k => {
          const parts = k.split('___');
          const kArt = (parts[0] || '').trim().toLowerCase();
          const kFab = (parts[1] || '').trim().toLowerCase();
          const kW = (parts[3] || '').replace(/"/g, '').trim().toLowerCase();
          return kArt === artName.toLowerCase() && (!fabName || kFab === fabName.toLowerCase()) && kW === wClean.toLowerCase();
        });
        return fuzzyKey ? (parseFloat(o.widthDyedRates[fuzzyKey]) || 0) : 0;
      };
      const widthConsMapForRow = {};
      const widthReqMapForRow = {};
      const widthListForRow = cleanWidthStr
        ? cleanWidthStr.split(',').map(s => s.replace(/"/g, '').trim()).filter(Boolean)
        : [];
      widthListForRow.forEach(wItem => {
        const dW = resolveDyedForWidth(wItem);
        if (dW > 0) {
          const exactPerPc = isDyedSrc ? dW : (dW * (1 + currentShrink / 100));
          widthConsMapForRow[wItem] = Number(exactPerPc.toFixed(2));
          if (currentPcs > 0) {
            widthReqMapForRow[wItem] = Number((exactPerPc * currentPcs).toFixed(2));
          }
        }
      });
      const rawDyedForCons = parseFloat(fc.dyedRate || fc.dyedPerPiece || 0) || resolveDyedForWidth(widthListForRow[0] || cleanWidthStr);
      const directGreigeCons = parseFloat(fc.greigeRate || fc.greigeLengthPerPiece || fc.greigePerPiece || 0);
      const currentGreigeCons = directGreigeCons > 0
        ? directGreigeCons
        : (rawDyedForCons > 0
          ? Number((isDyedSrc ? rawDyedForCons : rawDyedForCons * (1 + currentShrink / 100)).toFixed(2))
          : 0);
      const currentCons = currentGreigeCons || parseFloat(fc.dyedPerPiece || fc.greigeLengthPerPiece || fc.consumption || 0);

      // Prefer exact requirement calculated from the active PO width in widthDyedRates so it matches OrderDetailView TOTAL GREIGE/DYED
      const primaryPoWidth = widthListForRow[0] || cleanWidthStr;
      const primaryDyedRate = primaryPoWidth ? resolveDyedForWidth(primaryPoWidth) : 0;
      if (primaryDyedRate > 0 && currentPcs > 0) {
        const exactPerPc = isDyedSrc ? primaryDyedRate : (primaryDyedRate * (1 + currentShrink / 100));
        req = Number((exactPerPc * currentPcs).toFixed(2));
      }

      // Rate extraction from Order / Consumption / widthDyedRates / customMarketRates
      let itemRate = 0;
      if (fc.dyedRate && parseFloat(fc.dyedRate) > 0) {
        itemRate = parseFloat(fc.dyedRate);
      } else if (fc.rate && parseFloat(fc.rate) > 0) {
        itemRate = parseFloat(fc.rate);
      } else if (fc.fabricRate && parseFloat(fc.fabricRate) > 0) {
        itemRate = parseFloat(fc.fabricRate);
      } else if (fc.marketRate && parseFloat(fc.marketRate) > 0) {
        itemRate = parseFloat(fc.marketRate);
      } else if (fc.price && parseFloat(fc.price) > 0) {
        itemRate = parseFloat(fc.price);
      } else if (fc.cost && parseFloat(fc.cost) > 0) {
        itemRate = parseFloat(fc.cost);
      }

      if (!itemRate && o.widthDyedRates && typeof o.widthDyedRates === 'object') {
        const kExact = `${artName}___${fabName}___${roleName}___${cleanWidthStr}`;
        const kNoRole = `${artName}___${fabName}______${cleanWidthStr}`;
        const kFuzzy = Object.keys(o.widthDyedRates).find(k => {
          const lk = k.toLowerCase();
          return lk.includes(artName.toLowerCase()) && lk.includes(cleanWidthStr.toLowerCase());
        });
        const rVal = o.widthDyedRates[kExact] ?? o.widthDyedRates[kNoRole] ?? (kFuzzy ? o.widthDyedRates[kFuzzy] : null);
        if (rVal && parseFloat(rVal) > 0) {
          itemRate = parseFloat(rVal);
        }
      }

      if (!itemRate && o.customMarketRates && typeof o.customMarketRates === 'object') {
        const cmVal = o.customMarketRates[`${artName}___${fabName}___${cleanWidthStr}`] ||
          o.customMarketRates[`${fabName}_${cleanWidthStr}`] ||
          o.customMarketRates[fabName];
        if (cmVal && parseFloat(cmVal) > 0) {
          itemRate = parseFloat(cmVal);
        }
      }

      if (!itemRate && Array.isArray(o.articles)) {
        const artMatch = o.articles.find(a =>
          String(a.name || '').toLowerCase() === artName.toLowerCase()
        );
        if (artMatch) {
          const fabMatch = (artMatch.fabrics || []).find(f =>
            String(f.fabricQuality || f.fabricName || '').toLowerCase() === fabName.toLowerCase()
          ) || artMatch.fabrics?.[0];
          if (fabMatch && (fabMatch.rate || fabMatch.price || fabMatch.cost || fabMatch.defaultRate)) {
            itemRate = parseFloat(fabMatch.rate || fabMatch.price || fabMatch.cost || fabMatch.defaultRate) || 0;
          }
        }
      }

      if (!groupsMap.has(groupKey)) {
        groupsMap.set(groupKey, {
          id: `${o.id}-IT${idx + 1}`,
          style: itemStyle,
          fabric: fabName || 'Fabric',
          fabricId: fc.fabricId || 'FAB-001',
          color: colName,
          colorHex: resolvedColorHex,
          process: resolvedProcess,
          articles: artName ? [artName] : [],
          width: cleanWidthStr,
          widthConsMap: { ...widthConsMapForRow },
          widthReqMap: { ...widthReqMapForRow },
          rate: itemRate,
          requiredMeters: req,
          alreadyReceivedMeters: rec,
          pcs: currentPcs,
          totalCons: currentCons,
          greigeCons: currentGreigeCons,
          maxShrinkage: currentShrink,
          count: 1,
          subItems: [fc]
        });
      } else {
        const grp = groupsMap.get(groupKey);
        grp.requiredMeters += req;
        grp.alreadyReceivedMeters += rec;
        if ((!grp.rate || grp.rate === 0) && itemRate) {
          grp.rate = itemRate;
        }
        if (artName && !grp.articles.includes(artName)) {
          grp.articles.push(artName);
        }
        if (Object.keys(widthConsMapForRow).length > 0) {
          grp.widthConsMap = { ...(grp.widthConsMap || {}), ...widthConsMapForRow };
        }
        if (Object.keys(widthReqMapForRow).length > 0) {
          const nextReqMap = { ...(grp.widthReqMap || {}) };
          Object.entries(widthReqMapForRow).forEach(([wk, wv]) => {
            nextReqMap[wk] = Number(((nextReqMap[wk] || 0) + wv).toFixed(2));
          });
          grp.widthReqMap = nextReqMap;
        }
        // Sum pieces across combined articles
        grp.pcs += currentPcs;
        grp.totalCons += currentCons;
        grp.maxShrinkage = Math.max(grp.maxShrinkage, currentShrink);
        grp.count += 1;
        grp.subItems.push(fc);
      }
    });

    groupsMap.forEach((entry) => {
      const req = Number(entry.requiredMeters.toFixed(2));
      const rec = Number(entry.alreadyReceivedMeters.toFixed(2));
      const joinedArticles = entry.articles.join(' + ') || 'General';

      // Use the exact color-wise piece sum (entry.pcs) from fabricConsumptions;
      // only fall back to article-level totals if entry.pcs is 0
      let totalPcs = entry.pcs || 0;
      if (totalPcs === 0 && Array.isArray(o.articles) && entry.articles.length > 0) {
        const sumFromArticles = entry.articles.reduce((sum, aName) => {
          const art = o.articles.find(a => String(a.name || '').toLowerCase() === String(aName || '').toLowerCase());
          return sum + (parseInt(art?.totalPieces || art?.pieces || art?.quantity || 0, 10) || 0);
        }, 0);
        if (sumFromArticles > 0) {
          totalPcs = sumFromArticles;
        }
      }

      // Calculate ordered meters & pieces from storedPOs for this combined requirement
      let ord = 0;
      let ordPcs = 0;
      if (Array.isArray(storedPOs) && storedPOs.length > 0) {
        storedPOs.forEach(p => {
          if (p.linked_sales_order_id === o.id && p.status !== 'Cancelled') {
            (p.items || []).forEach(it => {
              const itFab = String(it.fabric_name || it.fabric || '').toLowerCase().trim();
              const grpFab = String(entry.fabric || '').toLowerCase().trim();
              const itCol = String(it.color_name || it.color || '').toLowerCase().trim();
              const grpCol = String(entry.color || '').toLowerCase().trim();
              const itWidth = String(it.width || '').replace(/"/g, '').trim();
              const grpWidth = String(entry.width || '').replace(/"/g, '').trim();
              const itArt = String(it.article_name || it.article || '').toLowerCase().trim();
              const grpWidths = grpWidth ? grpWidth.split(',').map(w => w.replace(/"/g, '').trim()).filter(Boolean) : [];
              const itWidths = itWidth ? itWidth.split(',').map(w => w.replace(/"/g, '').trim()).filter(Boolean) : [];

              const fabMatch = !itFab || !grpFab || itFab === grpFab;
              const colMatch = !itCol || !grpCol || itCol === grpCol;
              const widthMatch =
                itWidths.length === 0 ||
                grpWidths.length === 0 ||
                itWidth === grpWidth ||
                itWidths.some(iw => grpWidths.includes(iw));

              const artMatch = !itArt ||
                itArt === joinedArticles.toLowerCase() ||
                entry.articles.some(a => a.toLowerCase().trim() === itArt) ||
                joinedArticles.toLowerCase().includes(itArt);

              if (fabMatch && colMatch && widthMatch && artMatch) {
                ord += (parseFloat(it.quantity_meters) || 0);
                ordPcs += (parseInt(it.quantity_pieces, 10) || 0);
              }
            });
          }
        });
      }

      ord = Number(ord.toFixed(2));
      const isOrdered = req > 0 ? (ord >= req - 0.01) : (ord > 0);
      const isPartiallyOrdered = req > 0 && ord > 0.01 && ord < (req - 0.01);
      const pending = req > 0 ? Math.max(0, Number((req - ord).toFixed(2))) : 0;

      // Prefer Greige (m/pc) consumption from Sales Order; otherwise fall back to avg required meters / pieces
      let finalCons = entry.greigeCons > 0
        ? Number(entry.greigeCons.toFixed(2))
        : (totalPcs > 0
          ? Number((req / totalPcs).toFixed(3))
          : (entry.totalCons > 0 ? Number(entry.totalCons.toFixed(3)) : 2.50));

      items.push({
        id: entry.id,
        style: entry.style,
        fabric: entry.fabric,
        fabricId: entry.fabricId,
        color: entry.color,
        colorHex: entry.colorHex,
        process: entry.process || '',
        article: joinedArticles,
        articlesList: entry.articles,
        width: entry.width,
        widthConsMap: entry.widthConsMap || {},
        widthReqMap: entry.widthReqMap || {},
        combinedCount: entry.count || 1,
        rate: entry.rate || 0,
        requiredMeters: req,
        alreadyReceivedMeters: rec,
        orderedMeters: ord,
        orderedPcs: ordPcs,
        pendingMeters: pending,
        status: isOrdered ? 'Already Ordered' : (isPartiallyOrdered ? 'Partially Ordered' : 'Not Ordered'),
        consumption: finalCons,
        greigeConsumption: entry.greigeCons > 0 ? Number(entry.greigeCons.toFixed(2)) : finalCons,
        shrinkage: entry.maxShrinkage || 4.0,
        pcs: totalPcs || (finalCons > 0 ? Math.floor(req / finalCons) : 0)
      });
    });
    return items;
  };

  const loadDynamicSalesOrders = () => {
    try {
      const stored = JSON.parse(localStorage.getItem('erp_sales_orders_v1') || '[]');
      let storedPOs = [];
      try {
        const rawPOs = localStorage.getItem('erp_process_pos_v1') || localStorage.getItem('erp_process_pos');
        if (rawPOs) storedPOs = JSON.parse(rawPOs);
      } catch (e) { }

      if (Array.isArray(stored) && stored.length > 0) {
        return stored
          .filter(o => o && String(o.status || '').trim().toLowerCase() === 'confirmed')
          .map(o => {
            const styles = Array.isArray(o.styles) && o.styles.length > 0
              ? o.styles
              : (o.styleName ? [o.styleName] : []);

            const custName = (Array.isArray(o.customerOrders) && o.customerOrders.length > 0)
              ? o.customerOrders.map(c => c.customerName).filter(Boolean).join(', ')
              : (o.customerName || o.customer || o.buyerName || '');

            return {
              id: o.id,
              customer: custName,
              brand: o.brandName || o.brand || '',
              styleName: o.styleName || (styles[0] || ''),
              deliveryDate: o.expectedDelivery || o.deliveryDate || '',
              status: o.status || '',
              styles: styles,
              items: buildOrderItems(o, storedPOs, true),
              separateItems: buildOrderItems(o, storedPOs, false)
            };
          });
      }
    } catch (e) { }
    return [];
  };

  // Per-style toggle: true = combine same Fabric/Color/Width, false/unset = keep articles separate (default)
  const [combineStyleMap, setCombineStyleMap] = useState({});
  const isStyleCombined = (sIdx) => combineStyleMap[sIdx] === true;
  const setStyleCombined = (sIdx, val) => setCombineStyleMap(prev => ({ ...prev, [sIdx]: val }));
  const [availableSalesOrders, setAvailableSalesOrders] = useState(() => loadDynamicSalesOrders());

  useEffect(() => {
    const handleOrdersSync = () => setAvailableSalesOrders(loadDynamicSalesOrders());
    window.addEventListener('storage', handleOrdersSync);
    window.addEventListener('erp_orders_updated', handleOrdersSync);
    window.addEventListener('erp_sales_order_updated', handleOrdersSync);
    return () => {
      window.removeEventListener('storage', handleOrdersSync);
      window.removeEventListener('erp_orders_updated', handleOrdersSync);
      window.removeEventListener('erp_sales_order_updated', handleOrdersSync);
    };
  }, []);

  // Helper function to read Fabric Master from localStorage
  const loadFabricsFromMaster = () => {
    try {
      const s = localStorage.getItem('raindrop_fabrics_v1');
      if (s) {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(f => {
            let parsedWidths = [];
            if (Array.isArray(f.widths)) {
              parsedWidths = f.widths;
            } else if (typeof f.widths === 'string' && f.widths.trim()) {
              try {
                const j = JSON.parse(f.widths);
                parsedWidths = Array.isArray(j) ? j : f.widths.split(',').map(s => s.trim()).filter(Boolean);
              } catch (e) {
                parsedWidths = f.widths.split(',').map(s => s.trim()).filter(Boolean);
              }
            } else if (Array.isArray(f.availableWidths)) {
              parsedWidths = f.availableWidths;
            }
            return {
              id: f.id,
              name: f.qualityName || f.name,
              widths: parsedWidths.length > 0 ? parsedWidths : ['44', '48', '58'],
              shrinkage: parseFloat(f.defaultShrinkage) || 4.0,
              defaultRate: f.defaultRate || ''
            };
          });
        }
      }
    } catch (e) { }
    return [
      { id: 'FAB-001', name: '100x100 Voile (Grey)', widths: ['44', '48', '58'], defaultRate: '', shrinkage: 4.0 },
      { id: 'FAB-002', name: 'Rayon 14kg Liva', widths: ['44', '48', '58'], defaultRate: '', shrinkage: 5.0 },
      { id: 'FAB-003', name: 'Cotton Cambric 60*60', widths: ['44', '58'], defaultRate: '', shrinkage: 3.5 }
    ];
  };

  // Helper function to read Color Master from localStorage
  const loadColorsFromMaster = () => {
    const list = getStoredColorsMaster();
    if (list && list.length > 0) return list;
    return [
      { id: 'COL-001', name: 'White', hex: '#FFFFFF' },
      { id: 'COL-002', name: 'Black', hex: '#000000' },
      { id: 'COL-003', name: 'Navy Blue', hex: '#000080' },
      { id: 'COL-004', name: 'Beige', hex: '#F5F5DC' },
      { id: 'COL-005', name: 'Dusty Rose', hex: '#DCAE96' }
    ];
  };

  // Helper function to read Article Master from localStorage
  const loadArticlesFromMaster = () => {
    try {
      const s = localStorage.getItem('erp_articles_v1') || localStorage.getItem('erp_articles_master');
      if (s) {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(a => ({
            id: a.id || a.articleNo,
            name: a.name || a.articleName || a.title
          })).filter(a => Boolean(a.name));
        }
      }
    } catch (e) { }
    return [
      { id: 'ART-001', name: 'Kurta' },
      { id: 'ART-002', name: 'Pant' },
      { id: 'ART-003', name: 'Dupatta' },
      { id: 'ART-004', name: 'Top' },
      { id: 'ART-005', name: 'Anarkali' },
      { id: 'ART-006', name: 'Pyjama' },
      { id: 'ART-007', name: 'Kurta Set' }
    ];
  };

  // Helper function to read Vendors from localStorage
  const loadVendorsFromMaster = () => {
    try {
      const s = localStorage.getItem('raindrop_vendors_v1');
      if (s) {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) { }
    return initialVendors;
  };

  // Master State Hooks
  const [vendorList, setVendorList] = useState(loadVendorsFromMaster);
  const [fabricList, setFabricList] = useState(loadFabricsFromMaster);
  const [colorList, setColorList] = useState(loadColorsFromMaster);
  const [articleList, setArticleList] = useState(loadArticlesFromMaster);

  // Sync event listeners for dynamic masters
  useEffect(() => {
    const handleFabricsUpdate = () => setFabricList(loadFabricsFromMaster());
    const handleColorsUpdate = () => setColorList(loadColorsFromMaster());
    const handleArticlesUpdate = () => setArticleList(loadArticlesFromMaster());
    const handleVendorsUpdate = () => setVendorList(loadVendorsFromMaster());

    window.addEventListener('raindrop_fabrics_updated', handleFabricsUpdate);
    window.addEventListener('raindrop_colors_updated', handleColorsUpdate);
    window.addEventListener('erp_colors_updated', handleColorsUpdate);
    window.addEventListener('erp_articles_updated', handleArticlesUpdate);
    window.addEventListener('raindrop_vendors_updated', handleVendorsUpdate);

    return () => {
      window.removeEventListener('raindrop_fabrics_updated', handleFabricsUpdate);
      window.removeEventListener('raindrop_colors_updated', handleColorsUpdate);
      window.removeEventListener('erp_colors_updated', handleColorsUpdate);
      window.removeEventListener('erp_articles_updated', handleArticlesUpdate);
      window.removeEventListener('raindrop_vendors_updated', handleVendorsUpdate);
    };
  }, []);

  // Modal states for inline creation
  const [showInlineVendorModal, setShowInlineVendorModal] = useState(false);
  const [showInlineFabricModal, setShowInlineFabricModal] = useState(false);
  const [showInlineColorModal, setShowInlineColorModal] = useState(false);
  const [activeColorRowIndex, setActiveColorRowIndex] = useState(null);

  const handleVendorSaved = (newVendor) => {
    if (!newVendor) {
      setShowInlineVendorModal(false);
      return;
    }
    const vName = (newVendor.name || newVendor.vendorName || '').trim();
    const vId = newVendor.id || '';
    if (!vName) {
      setShowInlineVendorModal(false);
      return;
    }

    const updated = [newVendor, ...vendorList.filter(v => v.id !== vId && (v.name || v.vendorName) !== vName)];
    setVendorList(updated);
    try {
      localStorage.setItem('raindrop_vendors_v1', JSON.stringify(updated));
      window.dispatchEvent(new Event('raindrop_vendors_updated'));
    } catch (e) { }

    if (api && api.saveVendor) {
      api.saveVendor(newVendor).catch(() => { });
    }

    setVendorId(vId);
    setVendorName(vName);
    setShowAllVendors(true);
    setShowInlineVendorModal(false);
  };

  // Helper to auto-generate PO Number based on process type (Printing, Dyeing, etc.)
  const generateProcessPONumber = (type = 'Dyeing') => {
    let prefix = 'PPO';
    const lower = (type || '').toLowerCase();
    if (lower.includes('dye')) prefix = 'DYE';
    else if (lower.includes('print')) prefix = 'PRN';
    else if (lower.includes('process')) prefix = 'PRC';
    else if (lower.includes('embroid')) prefix = 'EMB';
    else if (lower.includes('wash')) prefix = 'WSH';
    else if (lower.includes('stitch')) prefix = 'STC';

    try {
      const rawStored = localStorage.getItem('erp_process_pos_v1') || localStorage.getItem('erp_process_pos') || '[]';
      const stored = JSON.parse(rawStored);
      const existingNums = (Array.isArray(stored) ? stored : []).map(p =>
        String(p.po_number || p.id || '').toUpperCase().trim()
      );
      for (let i = 0; i < 30; i++) {
        const rand4 = Math.floor(1000 + Math.random() * 9000);
        const candidate = `${prefix}-${rand4}`;
        if (!existingNums.includes(candidate) && !existingNums.includes(`PPO-${candidate}`) && !existingNums.includes(String(rand4))) {
          return candidate;
        }
      }
      return `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
    } catch (e) {
      return `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
    }
  };

  // Process Type State
  const [processType, setProcessType] = useState(initialPO?.process_type || '');

  // Header State - Auto-generate unique PO number when creating new
  const [poNumber, setPoNumber] = useState(
    initialPO?.po_number
      ? String(initialPO.po_number).replace(/^PPO-/, '')
      : generateProcessPONumber(initialPO?.process_type || '')
  );
  const [date, setDate] = useState(
    initialPO?.date || new Date().toISOString().split('T')[0]
  );
  const [issueDate, setIssueDate] = useState(
    initialPO?.issue_date || ''
  );
  const [vendorId, setVendorId] = useState(initialPO?.vendor_id || '');
  const [vendorName, setVendorName] = useState(initialPO?.vendor_name || '');
  const [showAllVendors, setShowAllVendors] = useState(false);

  const handleProcessTypeChange = (newType) => {
    setProcessType(newType);
    if (!initialPO || !initialPO.po_number) {
      if (newType) {
        setPoNumber(generateProcessPONumber(newType));
      }
    }
    if (linkedOrderId) {
      setMultipleWidthsAlert(getOrderWidthAlert(linkedOrderId, newType));
    }
  };

  // Requirement 2: Dynamically filter vendors strictly based on the selected Process PO Type
  const displayedVendors = React.useMemo(() => {
    if (!processType || showAllVendors || processType === 'All Processes') {
      return vendorList.filter((v) => v.active !== false || (v.name || v.vendorName) === vendorName);
    }
    const filtered = vendorList.filter((v) =>
      (v.active !== false || (v.name || v.vendorName) === vendorName) &&
      (vendorMatchesType(v, processType) || (v.name || v.vendorName) === vendorName)
    );
    return filtered;
  }, [vendorList, processType, showAllVendors, vendorName]);

  // Order Linkage (defaults to Link Sales Order; toggle switches to Custom / Direct)
  const [isOrderLinked, setIsOrderLinked] = useState(() => {
    if (!initialPO) return true;
    return Boolean(
      initialPO.linked_sales_order_id ||
      (Array.isArray(initialPO.linked_sales_order_ids) && initialPO.linked_sales_order_ids.length > 0)
    );
  });
  const [linkedOrderId, setLinkedOrderId] = useState(
    initialPO?.linked_sales_order_id || ''
  );
  const [linkedOrderIds, setLinkedOrderIds] = useState(() => {
    if (Array.isArray(initialPO?.linked_sales_order_ids) && initialPO.linked_sales_order_ids.length > 0) {
      return initialPO.linked_sales_order_ids;
    }
    return initialPO?.linked_sales_order_id ? [initialPO.linked_sales_order_id] : [];
  });

  // Style State
  const [styleCountOption, setStyleCountOption] = useState(() => {
    if (initialPO?.style_names && initialPO.style_names.length > 1) return '2+';
    return '1';
  });

  const [selectedStyles, setSelectedStyles] = useState(() => {
    if (initialPO?.style_names && initialPO.style_names.length > 0) {
      return initialPO.style_names;
    }
    return [];
  });

  const [customerBrandName, setCustomerBrandName] = useState(
    initialPO?.customer_brand_name || ''
  );
  const [deliveryDate, setDeliveryDate] = useState(
    initialPO?.delivery_date || ''
  );

  // Terms State - Zero Pre-filled text by default
  const [terms, setTerms] = useState(initialPO?.terms || '');

  // Line Items Template (PDF Section 3.1 & 3.2 - Clean empty defaults)
  const createBlankRow = (customStyle = '') => ({
    id: Date.now() + Math.random(),
    style_name: customStyle || (selectedStyles[0] || ''),
    fabric_id: '',
    fabric_name: '',
    color_id: '',
    color_name: '',
    color_hex: '#cbd5e1',
    article_name: '',
    width: '',
    quantity_meters: '',
    quantity_pieces: '',
    consumption_per_piece: '',
    shrinkage_percent: '',
    raw_fabric_meters: '',
    fabric_rate: '',
    dyeing_rate: '',
    total_actual_cost: '',
    total_amount: '',
    remarks: '',
    sample_photo: null,
    status: 'Not Ordered'
  });

  // Line Items - 1 blank row open by default for new PO
  const [items, setItems] = useState(() => {
    if (initialPO?.items && initialPO.items.length > 0) {
      return initialPO.items;
    }
    return [createBlankRow()];
  });

  const currentSelectedOrder = availableSalesOrders.find(o => o.id === linkedOrderId) || null;

  // Custom rates entered in Fabric Requirements table
  const [orderItemRates, setOrderItemRates] = useState({});

  // Requirement item IDs that have been selected / added to PO items
  const [selectedRequirementIds, setSelectedRequirementIds] = useState(
    () => (initialPO?.items || []).map(it => it.order_item_id).filter(Boolean)
  );

  // Toggle to hide selected requirement items from the active list
  const [hideSelectedRequirements, setHideSelectedRequirements] = useState(true);

  // Custom Styles Added by User
  const [customStyleInput, setCustomStyleInput] = useState('');
  const [addedCustomStyles, setAddedCustomStyles] = useState([]);
  const [draggedStyleIdx, setDraggedStyleIdx] = useState(null);
  const [dragOverStyleIdx, setDragOverStyleIdx] = useState(null);

  // Master Style Options (strictly dynamic from linked sales order, masters & user added styles)
  const masterStyleOptions = Array.from(new Set([
    ...(currentSelectedOrder?.styles || []),
    ...availableSalesOrders.flatMap(o => o.styles || []),
    ...(currentSelectedOrder?.items || []).map(it => it.article),
    ...(currentSelectedOrder?.items || []).map(it => it.style),
    ...availableSalesOrders.flatMap(o => (o.items || []).map(it => it.article)),
    ...articleList.map(a => a.name),
    ...addedCustomStyles
  ])).filter(Boolean);

  // Helper to resolve requirement items for each style in turn (PDF Section 3.2: Multi-Style display)
  const getRequirementsForStyle = (styleName, sIdx, shouldCombine = false) => {
    if (!styleName || !styleName.trim()) return [];
    const cleanStyle = styleName.trim().toLowerCase();

    // 1. If an order in availableSalesOrders directly matches this style
    const matchingOrder = availableSalesOrders.find(o =>
      (o.styles && o.styles.some(s => s.toLowerCase().trim() === cleanStyle)) ||
      (o.styleName && o.styleName.toLowerCase().trim() === cleanStyle) ||
      cleanStyle.includes(o.id.toLowerCase()) ||
      (o.items && o.items.some(it => String(it.style || '').toLowerCase().trim() === cleanStyle))
    );

    if (matchingOrder) {
      const mItems = shouldCombine ? matchingOrder.items : (matchingOrder.separateItems || matchingOrder.items);
      if (Array.isArray(mItems) && mItems.length > 0) {
        const exactStyleItems = mItems.filter(it =>
          String(it.style || '').toLowerCase().trim() === cleanStyle
        );
        if (exactStyleItems.length > 0) return exactStyleItems;
        return mItems;
      }
    }

    // 2. Check currentSelectedOrder items
    const curItems = currentSelectedOrder
      ? (shouldCombine ? currentSelectedOrder.items : (currentSelectedOrder.separateItems || currentSelectedOrder.items))
      : null;
    if (curItems && Array.isArray(curItems)) {
      // Check if any item matches the style name or article name
      const byArticleOrStyle = curItems.filter(it => {
        const itStyle = String(it.style || '').toLowerCase().trim();
        const itArt = String(it.article || '').toLowerCase().trim();
        return itStyle === cleanStyle ||
          itArt === cleanStyle ||
          itArt.includes(cleanStyle) ||
          cleanStyle.includes(itArt) ||
          (sIdx === 0 && (/top|kurta|shirt/i.test(cleanStyle) && /kurta|top|shirt/i.test(itArt))) ||
          (sIdx === 1 && (/bottom|pant|pyjama|salwar|penat/i.test(cleanStyle) && /pant|pyjama|salwar|penat|bottom/i.test(itArt)));
      });

      if (byArticleOrStyle.length > 0) return byArticleOrStyle;

      // If multi-style PO and current order has top and bottom articles, partition them
      if (styleCountOption === '2+' || styleCountOption === 'more') {
        const bottomItems = curItems.filter(it =>
          /pant|penat|pyjama|salwar|trouser|bottom/i.test(String(it.article || ''))
        );
        const topItems = curItems.filter(it =>
          !/pant|penat|pyjama|salwar|trouser|bottom/i.test(String(it.article || ''))
        );

        if (bottomItems.length > 0 && topItems.length > 0) {
          if (sIdx === 0) return topItems;
          if (sIdx === 1) return bottomItems;
        }
      }
    }

    // 3. Fallback for custom or master style:
    const defFab = fabricList[sIdx % Math.max(1, fabricList.length)] || { id: 'FAB-001', name: 'Cotton 100*100' };
    const defCol = colorList[0] || { name: 'Black', hex: '#000000' };
    const artName = sIdx === 1 ? 'Pant / Bottom' : 'Kurta / Top';

    return [
      {
        id: `REQ-${cleanStyle.replace(/\W+/g, '_')}-${sIdx + 1}`,
        style: styleName,
        fabric: defFab.name || 'Cotton 100*100',
        fabricId: defFab.id || 'FAB-001',
        color: defCol.name || 'Black',
        colorHex: defCol.hex || '#000000',
        article: artName,
        width: '44"',
        rate: 0,
        requiredMeters: 300,
        alreadyReceivedMeters: 0,
        orderedMeters: 0,
        pendingMeters: 300,
        status: 'Not Ordered',
        consumption: sIdx === 1 ? 2.0 : 2.5,
        shrinkage: 4.0,
        pcs: 100,
        isCustomStyleRequirement: true
      }
    ];
  };

  const handleAddCustomStyle = () => {
    if (isLocked) return;
    const trimmed = customStyleInput.trim();
    if (!trimmed) return;
    if (!addedCustomStyles.includes(trimmed)) {
      setAddedCustomStyles(prev => [...prev, trimmed]);
    }
    if (styleCountOption === '1') {
      setSelectedStyles([trimmed]);
      setItems(prev => prev.map(it => ({ ...it, style_name: trimmed })));
    } else {
      setSelectedStyles(prev => [...prev.filter(Boolean), trimmed]);
      if (items.length > 0 && !items[0].style_name) {
        updateItem(0, { style_name: trimmed });
      }
    }
    setCustomStyleInput('');
  };

  // Style handlers
  const handleStyleCountChange = (opt) => {
    if (isLocked) return;
    setStyleCountOption(opt);
    if (opt === '1') {
      const single = selectedStyles.length > 0 ? selectedStyles[0] : '';
      setSelectedStyles(single ? [single] : ['']);
      if (single) {
        setItems(prev => prev.map(it => ({ ...it, style_name: single })));
      }
    } else if (selectedStyles.length < 2) {
      setSelectedStyles([selectedStyles[0] || '', '']);
    }
  };

  const handleUpdateStyleAt = (idx, value) => {
    if (isLocked) return;
    const updated = [...selectedStyles];
    updated[idx] = value;
    setSelectedStyles(updated);
    if (styleCountOption === '1') {
      setItems(prev => prev.map(it => ({ ...it, style_name: value })));
    }
    // PDF Section 3.2: Starting from Style auto-fetches & links matching Sales Order data
    if (value && value.trim()) {
      const cleanVal = value.trim().toLowerCase();
      const matchingOrder = availableSalesOrders.find(o =>
        (o.styles && o.styles.some(s => s.toLowerCase().trim() === cleanVal)) ||
        (o.styleName && o.styleName.toLowerCase().trim() === cleanVal) ||
        cleanVal.includes(o.id.toLowerCase()) ||
        (o.items && o.items.some(it =>
          String(it.style || '').toLowerCase().trim() === cleanVal ||
          String(it.article || '').toLowerCase().trim() === cleanVal
        ))
      );
      if (matchingOrder) {
        if (!linkedOrderId || styleCountOption === '1') {
          setIsOrderLinked(true);
          setLinkedOrderId(matchingOrder.id);
          if (matchingOrder.customer) setCustomerBrand(matchingOrder.customer);
          if (matchingOrder.deliveryDate) setDeliveryDate(matchingOrder.deliveryDate);
        }
        checkOrderWidthAlert(matchingOrder.id, matchingOrder);
      }
    }
  };

  const handleAddStyleSlot = () => {
    if (isLocked) return;
    setSelectedStyles([...selectedStyles, '']);
  };

  const handleRemoveStyleSlot = (idx) => {
    if (isLocked) return;
    if (selectedStyles.length <= 1) {
      setSelectedStyles([]);
    } else {
      setSelectedStyles(selectedStyles.filter((_, i) => i !== idx));
    }
  };

  const handleReorderStyle = (fromIdx, toIdx) => {
    if (isLocked || fromIdx === toIdx) return;
    if (fromIdx < 0 || fromIdx >= selectedStyles.length || toIdx < 0 || toIdx >= selectedStyles.length) return;
    const updated = [...selectedStyles];
    const [movedItem] = updated.splice(fromIdx, 1);
    updated.splice(toIdx, 0, movedItem);
    setSelectedStyles(updated);
  };

  const [multipleWidthsAlert, setMultipleWidthsAlert] = useState('');

  // Compute width alert message for any given Sales Order ID
  const getOrderWidthAlert = (orderId, targetProcessType = processType) => {
    if (!orderId) return '';
    const unresolvedWidths = new Set();
    let missingPoWidthSelection = false;

    try {
      const rawOrders = JSON.parse(localStorage.getItem('erp_sales_orders_v1') || '[]');
      const rawOrd = (Array.isArray(rawOrders) ? rawOrders : []).find(o => o.id === orderId);
      if (rawOrd) {
        const poWidthsMap = rawOrd.groupPoWidths && typeof rawOrd.groupPoWidths === 'object' ? rawOrd.groupPoWidths : {};
        const selectedWidthsMap = rawOrd.groupSelectedWidths && typeof rawOrd.groupSelectedWidths === 'object' ? rawOrd.groupSelectedWidths : {};
        const srcMap = rawOrd.articleSourcing && typeof rawOrd.articleSourcing === 'object' ? rawOrd.articleSourcing : {};
        const isFcDyed = (fc) => {
          const art = String(fc.article || fc.articleName || '').trim();
          const fab = String(fc.fabricQuality || fc.fabricName || '').trim();
          const role = String(fc.role || '').trim();
          const mode = srcMap[`${art}___${fab}___${role}`] || srcMap[`${art}___${fab}___`] || srcMap[`${art}_${fab}`] || srcMap[art] || fc.source || 'Greige';
          return String(mode).toLowerCase().includes('dyed');
        };
        const getFcProcess = (fc) => {
          const art = String(fc.article || fc.articleName || '').trim();
          const fab = String(fc.fabricQuality || fc.fabricName || '').trim();
          const role = String(fc.role || '').trim();
          const artMatch = Array.isArray(rawOrd.articles)
            ? rawOrd.articles.find(a => String(a.name || '').trim().toLowerCase() === art.toLowerCase())
            : null;
          const fabMatch = artMatch
            ? ((artMatch.fabrics || []).find(f =>
              String(f.fabricQuality || f.fabricName || f.quality || '').trim().toLowerCase() === fab.toLowerCase() &&
              (!role || String(f.role || f.pieceLabel || 'Main').trim().toLowerCase() === role.toLowerCase())
            ) ||
              (artMatch.fabrics || []).find(f =>
                String(f.fabricQuality || f.fabricName || f.quality || '').trim().toLowerCase() === fab.toLowerCase()
              ) ||
              artMatch.fabrics?.[0])
            : null;
          return String(fc.process || fc.firstProcess || fabMatch?.process || '').trim();
        };
        const matchesProcess = (fc) => {
          if (!targetProcessType || targetProcessType === 'All Processes') return true;
          const p = getFcProcess(fc);
          return !p || p.toLowerCase() === String(targetProcessType).toLowerCase();
        };
        const fcList = (Array.isArray(rawOrd.fabricConsumptions) ? rawOrd.fabricConsumptions : [])
          .filter(fc => !isFcDyed(fc) && matchesProcess(fc));
        const activeGroupKeys = new Set(
          fcList.map(fc => `${fc.articleName}___${fc.fabricQuality || ''}___${fc.role || ''}`)
        );

        Object.entries(selectedWidthsMap).forEach(([k, arr]) => {
          if (!activeGroupKeys.has(k)) return;
          const matchingFc = fcList.find(fc => `${fc.articleName}___${fc.fabricQuality || ''}___${fc.role || ''}` === k);
          const poVal = poWidthsMap[k];
          const hasPoWidth = Boolean(
            (Array.isArray(poVal)
              ? poVal.some(w => w && String(w).trim() && w !== '—' && w !== '-')
              : (poVal && String(poVal).trim() && poVal !== '—' && poVal !== '-')) ||
            (matchingFc?.poWidth && String(matchingFc.poWidth).trim() && matchingFc.poWidth !== '—' && matchingFc.poWidth !== '-')
          );
          if (!hasPoWidth && Array.isArray(arr) && arr.length > 0) {
            missingPoWidthSelection = true;
            arr.forEach(w => {
              const clean = String(w || '').replace(/["\s—-]/g, '');
              if (clean) unresolvedWidths.add(`${clean}"`);
            });
          }
        });

        fcList.forEach(fc => {
          const art = String(fc.article || fc.articleName || '').trim();
          const fab = String(fc.fabricQuality || fc.fabricName || '').trim();
          const role = String(fc.role || '').trim();
          const kExact = `${art}___${fab}___${role}`;
          const kNoRole = `${art}___${fab}___`;
          const poVal = poWidthsMap[kExact] ?? poWidthsMap[kNoRole];
          const hasPoMapW = Array.isArray(poVal)
            ? poVal.some(w => w && String(w).trim() && w !== '—' && w !== '-')
            : Boolean(poVal && String(poVal).trim() && poVal !== '—' && poVal !== '-');
          const hasFcW = Boolean(
            (fc?.poWidth && fc.poWidth !== '—' && fc.poWidth !== '-') ||
            (fc?.width && fc.width !== '—' && fc.width !== '-') ||
            (fc?.selectedWidth && fc.selectedWidth !== '—' && fc.selectedWidth !== '-') ||
            (Array.isArray(fc?.selectedWidths) && fc.selectedWidths.length === 1 && fc.selectedWidths[0] && fc.selectedWidths[0] !== '—')
          );
          const selArr = selectedWidthsMap[kExact] ?? selectedWidthsMap[kNoRole];
          const hasSingleSelW = Array.isArray(selArr) && selArr.length === 1 && selArr[0] && selArr[0] !== '—';
          if (!hasPoMapW && !hasFcW && !hasSingleSelW) {
            missingPoWidthSelection = true;
            if (Array.isArray(fc?.selectedWidths)) {
              fc.selectedWidths.forEach(w => {
                const clean = String(w || '').replace(/["\s—-]/g, '');
                if (clean) unresolvedWidths.add(`${clean}"`);
              });
            }
          }
        });
      }
    } catch (e) { }

    const distinctUnresolved = Array.from(unresolvedWidths);
    if (distinctUnresolved.length > 1) {
      return `Multiple widths (${distinctUnresolved.join(', ')}) are selected in Order #${orderId}. Please first select a PO width in the Order ("Select for PO") before creating a Process PO.`;
    }
    if (missingPoWidthSelection) {
      return `PO width is not selected in Order #${orderId}. Please first select a width in the Order ("Select for PO") before creating a Process PO.`;
    }
    return '';
  };

  // Check if any row/group in the Sales Order has no PO width selected (or >1 unresolved width) in "Select for PO"
  const checkOrderWidthAlert = (orderId) => {
    const msg = getOrderWidthAlert(orderId);
    setMultipleWidthsAlert(msg);
  };

  // Order selection handler (supports multiple Sales Orders)
  const handleSelectOrder = (orderId) => {
    if (isLocked || !orderId) return;
    setLinkedOrderIds((prev) => (prev.includes(orderId) ? prev : [...prev, orderId]));
    setLinkedOrderId(orderId);
    setOrderItemRates({});
    setSelectedRequirementIds([]);
    const ord = availableSalesOrders.find(o => o.id === orderId);
    if (ord) {
      if (ord.brand) setCustomerBrandName(ord.brand);
      if (ord.deliveryDate) setDeliveryDate(ord.deliveryDate);
      if (ord.styles && ord.styles.length > 0) {
        setSelectedStyles(ord.styles);
        setStyleCountOption(ord.styles.length > 1 ? '2+' : '1');
      }
    }
    checkOrderWidthAlert(orderId, ord);
  };

  const handleRemoveLinkedOrder = (orderIdToRemove) => {
    if (isLocked) return;
    setLinkedOrderIds((prev) => {
      const next = prev.filter((id) => id !== orderIdToRemove);
      if (linkedOrderId === orderIdToRemove) {
        const nextPrimary = next[0] || '';
        setLinkedOrderId(nextPrimary);
        if (nextPrimary) {
          const ord = availableSalesOrders.find((o) => o.id === nextPrimary);
          checkOrderWidthAlert(nextPrimary, ord);
        }
      }
      return next;
    });
  };

  // Section editable helper
  const isSectionEditable = (section) => {
    if (isLocked) return false;
    if (!isReadOnly) return true;
    return editingSection === section || editingSection === 'all';
  };

  const getWidthConsMapForItem = (item) => {
    const map = { ...(item?.width_cons_map || {}) };
    if (item?.order_item_id) {
      for (const ord of availableSalesOrders) {
        const matchIt = (ord.items || []).find(it => it.id === item.order_item_id) ||
          (ord.separateItems || []).find(it => it.id === item.order_item_id);
        if (matchIt?.widthConsMap) {
          Object.assign(map, matchIt.widthConsMap);
          break;
        }
      }
    }
    return map;
  };

  const getOrderWidthsForItem = (item) => {
    const poWidths = Array.isArray(item?.po_widths) ? item.po_widths : [];
    const mapWidths = Object.keys(getWidthConsMapForItem(item));
    const itemSplitWidths = String(item?.width || '').includes(',')
      ? String(item.width).split(',').map(w => w.replace(/"/g, '').trim()).filter(Boolean)
      : [];
    return Array.from(new Set([...poWidths, ...mapWidths, ...itemSplitWidths]));
  };

  // Get available widths for a specific item row (only Order PO widths for order-linked rows; Fabric Master widths for manual rows)
  const getAvailableWidthsForItem = (item) => {
    const orderWidths = getOrderWidthsForItem(item);
    if (item?.order_item_id && orderWidths.length > 0) {
      return orderWidths;
    }

    const matched =
      (item.fabric_id && fabricList.find(f => f.id === item.fabric_id)) ||
      (item.fabric_name && fabricList.find(f => (f.name || '').trim().toLowerCase() === item.fabric_name.trim().toLowerCase()));
    const fabWidths = (matched && Array.isArray(matched.widths) && matched.widths.length > 0)
      ? matched.widths.map(w => String(w).replace(/"/g, '').trim()).filter(Boolean)
      : ['44', '48', '50', '54', '58', '60'];

    if (orderWidths.length > 0) {
      return Array.from(new Set([...orderWidths, ...fabWidths]));
    }
    return fabWidths;
  };

  // =========================================================================
  // PDF SECTION 3.2: SEARCH NARROWING LOGIC
  // - "Selecting styles narrows every subsequent selection automatically: only fabric
  //    qualities actually used by the selected style(s) are offered"
  // - "Selecting fabric then narrows the colour list to colours actually ordered in that fabric"
  // - "Selecting colour narrows the article list the same way"
  // - "When not linked to an order (or for manual line items), full master data is available"
  // =========================================================================
  const getFilteredFabrics = (item) => {
    if (!item?.order_item_id) return fabricList;
    if (isOrderLinked && currentSelectedOrder && Array.isArray(currentSelectedOrder.items) && currentSelectedOrder.items.length > 0) {
      const activeStyles = selectedStyles.filter(Boolean);
      let relevantItems = currentSelectedOrder.items;
      if (item.style_name) {
        relevantItems = relevantItems.filter(it => it.style === item.style_name);
      } else if (activeStyles.length > 0) {
        relevantItems = relevantItems.filter(it => activeStyles.includes(it.style));
      }
      const orderFabricNames = Array.from(new Set(relevantItems.map(it => it.fabric).filter(Boolean)));
      if (orderFabricNames.length > 0) {
        const matched = fabricList.filter(f => orderFabricNames.includes(f.name));
        if (matched.length > 0) return matched;
      }
    }
    return fabricList;
  };

  const getFilteredColors = (item) => {
    if (!item?.order_item_id) return colorList;
    if (isOrderLinked && currentSelectedOrder && Array.isArray(currentSelectedOrder.items) && currentSelectedOrder.items.length > 0) {
      let relevantItems = currentSelectedOrder.items;
      if (item.style_name) {
        relevantItems = relevantItems.filter(it => it.style === item.style_name);
      }
      if (item.fabric_name) {
        relevantItems = relevantItems.filter(it => it.fabric === item.fabric_name);
      }
      const orderColorNames = Array.from(new Set(relevantItems.map(it => it.color).filter(Boolean)));
      if (orderColorNames.length > 0) {
        const matched = colorList.filter(c => orderColorNames.includes(c.name));
        if (matched.length > 0) return matched;
      }
    }
    return colorList;
  };

  const getFilteredArticles = (item) => {
    if (!item?.order_item_id) return articleList;
    if (isOrderLinked && currentSelectedOrder && Array.isArray(currentSelectedOrder.items) && currentSelectedOrder.items.length > 0) {
      let relevantItems = currentSelectedOrder.items;
      if (item.style_name) {
        relevantItems = relevantItems.filter(it => it.style === item.style_name);
      }
      if (item.fabric_name) {
        relevantItems = relevantItems.filter(it => it.fabric === item.fabric_name);
      }
      if (item.color_name) {
        relevantItems = relevantItems.filter(it => it.color === item.color_name);
      }
      const orderArticleNames = [];
      relevantItems.forEach(it => {
        if (it.article) orderArticleNames.push(it.article);
        if (Array.isArray(it.articlesList)) {
          it.articlesList.forEach(a => { if (a) orderArticleNames.push(a); });
        }
      });
      const uniqueOrderArticles = Array.from(new Set(orderArticleNames.filter(Boolean)));
      if (uniqueOrderArticles.length > 0) {
        const matched = [];
        uniqueOrderArticles.forEach(art => {
          const m = articleList.find(a => (a.name || '').toLowerCase() === art.toLowerCase());
          if (m) {
            matched.push(m);
          } else {
            matched.push({ id: art, name: art });
          }
        });
        if (matched.length > 0) return matched;
      }
    }
    return articleList;
  };

  // Recommended Dyeing/Job Work Rate by Width & Process Type (PDF Section 3.1 & 3.2)
  const getRecommendedDyeingRate = (item) => {
    const w = parseFloat(String(item.width || '').replace(/[^\d.]/g, '')) || 44;
    let base = w <= 44 ? 10 : (w <= 54 ? 12 : 15);
    const pType = String(processType || '').toLowerCase();
    if (pType.includes('print')) base += 5;
    else if (pType.includes('embroider')) base += 10;
    return base;
  };

  // Row update calculation using exact PDF Section 3.2 formulas
  const updateItem = (index, updates) => {
    if (isLocked) return;
    const updated = [...items];
    const item = { ...updated[index], ...updates };

    // PDF Section 12.1: Live re-validation of search narrowing when prior selection changes
    if (isOrderLinked && currentSelectedOrder) {
      if ('style_name' in updates && item.fabric_name) {
        const validFabrics = getFilteredFabrics(item);
        if (!validFabrics.some(f => f.name === item.fabric_name || f.id === item.fabric_id)) {
          item.fabric_id = '';
          item.fabric_name = '';
          item.color_id = '';
          item.color_name = '';
          item.color_hex = '';
          item.article_name = '';
        }
      }
      if (('style_name' in updates || 'fabric_id' in updates || 'fabric_name' in updates) && item.color_name) {
        const validColors = getFilteredColors(item);
        if (!validColors.some(c => c.name === item.color_name)) {
          item.color_id = '';
          item.color_name = '';
          item.color_hex = '';
          item.article_name = '';
        }
      }
      if (('style_name' in updates || 'fabric_id' in updates || 'fabric_name' in updates || 'color_name' in updates) && item.article_name) {
        const validArticles = getFilteredArticles(item);
        if (!validArticles.some(a => (a.name || a) === item.article_name)) {
          item.article_name = '';
        }
      }
    }

    // If fabric changed, lookup master shrinkage and default width
    if (updates.fabric_id && updates.fabric_id !== updated[index].fabric_id) {
      const matchedFab = fabricList.find(f => f.id === updates.fabric_id);
      if (matchedFab) {
        item.shrinkage_percent = matchedFab.shrinkage || 4.0;
        if (!item.width && matchedFab.widths && matchedFab.widths.length > 0) {
          item.width = String(matchedFab.widths[0]).replace(/"/g, '');
        }
      }
    }

    const shrinkage = parseFloat(item.shrinkage_percent) || 0;
    const consumption = parseFloat(item.consumption_per_piece) || 0;

    // Cap pieces & meters against remaining pending Order Pieces so e.g. 300 pcs cannot become 301
    let maxAllowedPcs = null;
    if (item.order_item_id && ('quantity_meters' in updates || 'quantity_pieces' in updates)) {
      for (let oIdx = 0; oIdx < availableSalesOrders.length; oIdx++) {
        const ord = availableSalesOrders[oIdx];
        const activeList = isStyleCombined(oIdx) ? (ord.items || []) : (ord.separateItems || []);
        const fallbackList = isStyleCombined(oIdx) ? (ord.separateItems || []) : (ord.items || []);
        const matchIt = activeList.find(it => it.id === item.order_item_id) ||
          fallbackList.find(it => it.id === item.order_item_id);
        if (matchIt && parseInt(matchIt.pcs, 10) > 0) {
          const totalReqPcs = parseInt(matchIt.pcs, 10) || 0;
          let baseOrderedPcs = parseInt(matchIt.orderedPcs || 0, 10) || 0;
          if (initialPO && Array.isArray(initialPO.items)) {
            const savedPcsInThisPO = initialPO.items.reduce((s, orig) => {
              return (orig.order_item_id === matchIt.id) ? s + (parseInt(orig.quantity_pieces, 10) || 0) : s;
            }, 0);
            baseOrderedPcs = Math.max(0, baseOrderedPcs - savedPcsInThisPO);
          }
          const otherRowsPcs = (updated || []).reduce((s, otherIt, oRowIdx) => {
            if (oRowIdx === index) return s;
            if (!doesPoItemCoverOrderReq(otherIt, matchIt)) return s;
            return s + (parseInt(otherIt.quantity_pieces, 10) || 0);
          }, 0);
          maxAllowedPcs = Math.max(0, totalReqPcs - baseOrderedPcs - otherRowsPcs);
          break;
        }
      }
    }

    // Bi-directional calculation (PDF Section 3.2 Quantity Calculations):
    // If consumption is specified:
    // 1) Metres entered -> Pieces = Math.floor(meters / consumption) (rounded down to whole garments)
    // 2) Pieces entered -> Metres = pieces * consumption
    // 3) Raw fabric metres = Metres * (1 + shrinkage / 100)
    if ('quantity_meters' in updates) {
      let meters = parseFloat(updates.quantity_meters);
      if (!isNaN(meters) && meters > 0) {
        if (consumption > 0) {
          let calcPcs = Math.floor(meters / consumption);
          if (maxAllowedPcs !== null && calcPcs > maxAllowedPcs) {
            calcPcs = maxAllowedPcs;
            meters = Number((maxAllowedPcs * consumption).toFixed(2));
            item.quantity_meters = meters;
          }
          item.quantity_pieces = calcPcs;
        }
        item.raw_fabric_meters = Number((meters * (1 + shrinkage / 100)).toFixed(2));
      } else {
        if (!('quantity_pieces' in updates)) item.quantity_pieces = '';
        item.raw_fabric_meters = '';
      }
    } else if ('quantity_pieces' in updates) {
      let pcs = parseInt(updates.quantity_pieces, 10);
      if (!isNaN(pcs) && pcs > 0) {
        if (maxAllowedPcs !== null && pcs > maxAllowedPcs) {
          pcs = maxAllowedPcs;
          item.quantity_pieces = maxAllowedPcs;
        }
        if (consumption > 0) {
          const calculatedMeters = Number((pcs * consumption).toFixed(2));
          item.quantity_meters = calculatedMeters;
          item.raw_fabric_meters = Number((calculatedMeters * (1 + shrinkage / 100)).toFixed(2));
        }
      } else {
        if (!('quantity_meters' in updates)) item.quantity_meters = '';
        item.raw_fabric_meters = '';
      }
    } else if ('consumption_per_piece' in updates || 'shrinkage_percent' in updates) {
      const meters = parseFloat(item.quantity_meters);
      const pcs = parseFloat(item.quantity_pieces);
      if (consumption > 0) {
        if (!isNaN(pcs) && pcs > 0) {
          const calculatedMeters = Number((pcs * consumption).toFixed(2));
          item.quantity_meters = calculatedMeters;
          item.raw_fabric_meters = Number((calculatedMeters * (1 + shrinkage / 100)).toFixed(2));
        } else if (!isNaN(meters) && meters > 0) {
          item.quantity_pieces = Math.floor(meters / consumption);
          item.raw_fabric_meters = Number((meters * (1 + shrinkage / 100)).toFixed(2));
        }
      }
    }

    // Cost calculations: Total Actual Cost = Fabric Purchase Rate + Dyeing/Job Work Rate per Metre
    const fabRate = parseFloat(item.fabric_rate) || 0;
    const dyeRate = parseFloat(item.dyeing_rate) || 0;
    const totalCostPerMeter = fabRate + dyeRate;
    item.total_actual_cost = Number(totalCostPerMeter.toFixed(2));

    const qMeters = parseFloat(item.quantity_meters) || 0;
    item.total_amount = Number((qMeters * totalCostPerMeter).toFixed(2));

    updated[index] = item;
    setItems(updated);
  };

  const addItemRow = () => {
    if (isLocked) return;
    setItems([...items, createBlankRow()]);
  };

  const removeItemRow = (index) => {
    if (isLocked) return;
    const itemToRemove = items[index];
    if (itemToRemove && itemToRemove.order_item_id) {
      setSelectedRequirementIds(prev => prev.filter(id => id !== itemToRemove.order_item_id));
    }
    const remaining = items.filter((_, i) => i !== index);
    setItems(remaining.length > 0 ? remaining : [createBlankRow()]);
  };

  const doesPoItemCoverOrderReq = (it, ordIt) => {
    if (!it || !ordIt) return false;
    if (it.order_item_id && ordIt.id && it.order_item_id === ordIt.id) return true;
    if (!it.order_item_id) return false;
    const isCombinedPoItem = Boolean(it.is_combined_item || String(it.article_name || '').includes('+'));
    const isCombinedOrdReq = Boolean((ordIt.combinedCount && ordIt.combinedCount > 1) || (Array.isArray(ordIt.subItems) && ordIt.subItems.length > 1) || String(ordIt.article || '').includes('+'));
    if (!isCombinedPoItem && !isCombinedOrdReq) return false;
    const ordFab = String(ordIt.fabric || '').trim().toLowerCase();
    const ordCol = String(ordIt.color || '').trim().toLowerCase();
    const itFab = String(it.fabric_name || '').trim().toLowerCase();
    const itCol = String(it.color_name || '').trim().toLowerCase();
    if (itFab !== ordFab || itCol !== ordCol) return false;
    const ordWidths = String(ordIt.width || '').split(',').map(w => w.replace(/"/g, '').trim().toLowerCase()).filter(Boolean);
    const itWidths = String(it.width || '').split(',').map(w => w.replace(/"/g, '').trim().toLowerCase()).filter(Boolean);
    const widthMatch =
      (ordWidths.length === 0 && itWidths.length === 0) ||
      ordWidths.some(w => itWidths.includes(w)) ||
      itWidths.some(w => ordWidths.includes(w));
    if (!widthMatch) return false;
    const ordArts = String(ordIt.article || '').split('+').map(a => a.trim().toLowerCase()).filter(Boolean);
    const itArts = String(it.article_name || '').split('+').map(a => a.trim().toLowerCase()).filter(Boolean);
    return ordArts.length > 0 && itArts.length > 0 && (ordArts.every(a => itArts.includes(a)) || itArts.every(a => ordArts.includes(a)));
  };

  const getOrderRequirementProgress = (ordIt, peerOrdItems = []) => {
    const req = parseFloat(ordIt?.requiredMeters || ordIt?.reqMeters || 0) || 0;
    const reqPcs = parseInt(ordIt?.pcs, 10) || 0;
    let baseProc = parseFloat(ordIt?.orderedMeters || ordIt?.processedMeters || 0) || 0;
    let baseProcPcs = parseInt(ordIt?.orderedPcs || 0, 10) || 0;
    // Exclude this PO's already-saved meters/pcs from baseProc so currentPOProc doesn't double-count them when editing/viewing
    if (initialPO && Array.isArray(initialPO.items) && ordIt?.id) {
      const savedInThisPO = initialPO.items.reduce((acc, orig) => {
        const matchesId = orig.order_item_id && orig.order_item_id === ordIt.id;
        const matchesAttrs = !orig.order_item_id &&
          String(orig.fabric_name || '').toLowerCase().trim() === String(ordIt.fabric || '').toLowerCase().trim() &&
          String(orig.color_name || '').toLowerCase().trim() === String(ordIt.color || '').toLowerCase().trim() &&
          String(orig.width || '').replace(/"/g, '').trim() === String(ordIt.width || '').replace(/"/g, '').trim();
        if (matchesId || matchesAttrs) {
          acc.m += (parseFloat(orig.quantity_meters) || 0);
          acc.p += (parseInt(orig.quantity_pieces, 10) || 0);
        }
        return acc;
      }, { m: 0, p: 0 });
      baseProc = Math.max(0, baseProc - savedInThisPO.m);
      baseProcPcs = Math.max(0, baseProcPcs - savedInThisPO.p);
    }
    const currentPOStats = (items || []).reduce((acc, it) => {
      if (!doesPoItemCoverOrderReq(it, ordIt)) return acc;
      const qty = parseFloat(it.quantity_meters) || 0;
      const qtyPcs = parseInt(it.quantity_pieces, 10) || 0;
      if (qty <= 0 && qtyPcs <= 0) return acc;
      const peers = Array.isArray(peerOrdItems) && peerOrdItems.length > 0
        ? peerOrdItems.filter(p => doesPoItemCoverOrderReq(it, p))
        : [];
      if (peers.length <= 1) {
        acc.m += qty;
        acc.p += qtyPcs;
        return acc;
      }
      // Distribute combined PO item's meters & pcs sequentially across all matching requirement rows
      let remM = qty;
      let remP = qtyPcs;
      let allocM = 0;
      let allocP = 0;
      peers.forEach((p, pIdx) => {
        const pReq = parseFloat(p?.requiredMeters || p?.reqMeters || 0) || 0;
        const pReqPcs = parseInt(p?.pcs, 10) || 0;
        const takeM = pIdx === peers.length - 1 ? remM : Math.min(pReq, remM);
        const takeP = pIdx === peers.length - 1 ? remP : Math.min(pReqPcs, remP);
        remM = Math.max(0, remM - takeM);
        remP = Math.max(0, remP - takeP);
        if (p === ordIt || (p?.id && ordIt?.id && p.id === ordIt.id)) {
          allocM += takeM;
          allocP += takeP;
        }
      });
      acc.m += allocM;
      acc.p += allocP;
      return acc;
    }, { m: 0, p: 0 });
    const proc = Number((baseProc + currentPOStats.m).toFixed(2));
    const pend = req > 0 ? Math.max(0, Number((req - proc).toFixed(2))) : 0;
    const procPcs = baseProcPcs + currentPOStats.p;
    const pendPcs = reqPcs > 0 ? Math.max(0, reqPcs - procPcs) : 0;
    return {
      required: req,
      processed: proc,
      pending: pend,
      balance: pend,
      requiredPcs: reqPcs,
      processedPcs: procPcs,
      pendingPcs: pendPcs,
      isCompleted: reqPcs > 0 ? pendPcs <= 0 : (req > 0 && pend <= 0.01)
    };
  };

  const isOrderRequirementSelected = (ordIt) => {
    if (!ordIt) return false;
    if (selectedRequirementIds.includes(ordIt.id)) return true;
    return items.some(it => doesPoItemCoverOrderReq(it, ordIt));
  };

  // Add Item from Order Requirement (PDF Section 3.2: auto-populate from Order, except qty/rates which are entered manually)
  const handleSelectOrderItem = (orderItem) => {
    if (isLocked) return;
    const reqMeters = parseFloat(orderItem.pendingMeters || orderItem.requiredMeters || 0);
    const totalPcs = parseInt(orderItem.pcs, 10) || 0;
    const cons = parseFloat(orderItem.greigeConsumption) > 0
      ? Number(parseFloat(orderItem.greigeConsumption).toFixed(2))
      : (totalPcs > 0 && reqMeters > 0
        ? Number((reqMeters / totalPcs).toFixed(3))
        : (parseFloat(orderItem.consumption) || 2.50));
    const shrink = parseFloat(orderItem.shrinkage) || 4.0;

    // Check if custom rate was entered in rate box (do not auto-fill order rate)
    const customRate = orderItemRates[orderItem.id];
    const itemRate = (customRate !== undefined && customRate !== '')
      ? (parseFloat(customRate) || 0)
      : '';

    // Match real fabric from fabricList so dropdown does not show "Select Fabric Quality"
    const matchedFab = fabricList.find(f =>
      (orderItem.fabricId && f.id === orderItem.fabricId) ||
      (orderItem.fabric && f.name && f.name.toLowerCase().trim() === orderItem.fabric.toLowerCase().trim())
    ) || fabricList.find(f =>
      orderItem.fabric && f.name && (f.name.toLowerCase().includes(orderItem.fabric.toLowerCase()) || orderItem.fabric.toLowerCase().includes(f.name.toLowerCase()))
    );

    const rawWidthStr = String(orderItem.width || '48');
    const parsedPoWidths = rawWidthStr
      .split(',')
      .map(w => w.replace(/"/g, '').trim())
      .filter(Boolean);
    const wReqMap = orderItem.widthReqMap || {};
    const firstPendingWidth = parsedPoWidths.find(pw => {
      const wReq = Number(wReqMap[pw]);
      if (!wReq || isNaN(wReq)) return false;
      const orderedForW = (items || []).reduce((sum, it) => {
        if (!doesPoItemCoverOrderReq(it, orderItem)) return sum;
        const itW = String(it.width || '').replace(/"/g, '').trim();
        if (itW && itW !== pw) return sum;
        return sum + (parseFloat(it.quantity_meters) || 0);
      }, 0);
      return (wReq - orderedForW) > 0.01;
    });
    const widthsToCreate = (!orderItem.isAddRemaining && parsedPoWidths.length > 1)
      ? parsedPoWidths
      : [firstPendingWidth || parsedPoWidths[0] || '48'];
    const wConsMap = orderItem.widthConsMap || {};
    const isCombItem = Boolean((orderItem.combinedCount && orderItem.combinedCount > 1) || (Array.isArray(orderItem.subItems) && orderItem.subItems.length > 1) || String(orderItem.article || '').includes('+'));

    const newRows = widthsToCreate.map((targetW, wIdx) => {
      const resolvedCons = (wConsMap[targetW] && parseFloat(wConsMap[targetW]) > 0)
        ? Number(parseFloat(wConsMap[targetW]).toFixed(2))
        : cons;
      const wReqVal = wReqMap[targetW] !== undefined ? Number(wReqMap[targetW]) : (parseFloat(orderItem.requiredMeters || orderItem.pendingMeters || 0) || '');
      return {
        id: Date.now() + Math.random() + wIdx,
        order_item_id: orderItem.id,
        is_combined_item: isCombItem,
        style_name: orderItem.style || selectedStyles[0] || '',
        process: orderItem.process || processType || 'Dyeing',
        process_type: orderItem.process || processType || 'Dyeing',
        fabric_id: matchedFab ? matchedFab.id : (orderItem.fabricId || 'FAB-001'),
        fabric_name: matchedFab ? matchedFab.name : (orderItem.fabric || '100x100 Voile (Grey)'),
        color_id: 'COL-001',
        color_name: orderItem.color || 'Beige',
        color_hex: orderItem.colorHex || '#F5F5DC',
        article_name: orderItem.article || 'Kurta',
        width: targetW,
        po_widths: parsedPoWidths,
        width_cons_map: wConsMap,
        quantity_meters: '',
        quantity_pieces: '',
        required_meters: wReqVal,
        consumption_per_piece: resolvedCons,
        shrinkage_percent: shrink,
        raw_fabric_meters: '',
        fabric_rate: itemRate !== '' ? itemRate : '',
        dyeing_rate: '',
        total_actual_cost: itemRate !== '' ? itemRate : 0,
        total_amount: 0,
        remarks: `Linked to Order requirement: ${orderItem.id} (${orderItem.article})`,
        sample_photo: null,
        status: 'Partially Ordered'
      };
    });

    if (items.length === 1 && !items[0].fabric_name && !items[0].quantity_meters) {
      setItems(newRows);
    } else {
      setItems([...items, ...newRows]);
    }

    // Mark as selected to hide/remove from pending list
    setSelectedRequirementIds(prev => prev.includes(orderItem.id) ? prev : [...prev, orderItem.id]);
  };

  // Standard terms insertion
  const handleInsertStandardTerms = () => {
    if (isLocked) return;
    setTerms('Goods delivered must be strictly as per sample and specification, within stipulated date. Any shade variance or defect exceeding standard tolerance will be subject to reprocessing or debit.');
  };

  // Grand Totals
  const grandTotalMeters = items.reduce((acc, it) => acc + (parseFloat(it.quantity_meters) || 0), 0);
  const grandTotalPieces = items.reduce((acc, it) => acc + (parseInt(it.quantity_pieces, 10) || 0), 0);
  const grandTotalCost = items.reduce((acc, it) => acc + (parseFloat(it.total_amount) || 0), 0);

  // Submit Handler (PDF Section 3.1 & 3.2)
  const handleSubmit = (andCreateChallan = false) => {
    if (isLocked) return;

    const cleanPoNum = poNumber ? String(poNumber).trim() : '';
    if (!cleanPoNum) {
      alert('Please enter a Process PO Number.');
      return;
    }
    if (andCreateChallan !== 'draft') {
      if (!vendorName) {
        alert('Please select or specify a Job Work Vendor.');
        return;
      }
      if (items.length === 0) {
        alert('Please add at least one fabric line item.');
        return;
      }
    }

    const fullPoId = cleanPoNum.startsWith('PPO-') ? cleanPoNum : `PPO-${cleanPoNum}`;

    let finalStatus = 'Issued';
    if (andCreateChallan === 'draft') {
      finalStatus = 'Draft';
    } else if (andCreateChallan === 'challan' || andCreateChallan === true) {
      finalStatus = 'Issued';
    } else {
      finalStatus = (initialPO?.status && initialPO.status !== 'Draft') ? initialPO.status : 'Issued';
    }

    const payload = {
      id: initialPO?.id || fullPoId,
      po_number: cleanPoNum.replace(/^PPO-/, ''),
      process_type: processType || 'Dyeing',
      process_name: processType || 'Dyeing',
      date: date,
      issue_date: issueDate,
      vendor_id: vendorId,
      vendor_name: vendorName,
      linked_sales_order_id: isOrderLinked ? (linkedOrderId || linkedOrderIds[0] || null) : null,
      linked_sales_order_ids: isOrderLinked ? linkedOrderIds : [],
      customer_brand_name: customerBrandName,
      delivery_date: deliveryDate,
      style_names: selectedStyles.filter(Boolean),
      fabric_quality: items[0]?.fabric_name || 'Fabric',
      total_meters: Number(grandTotalMeters.toFixed(2)),
      total_pieces: grandTotalPieces,
      total_estimated_cost: Number(grandTotalCost.toFixed(2)),
      status: finalStatus,
      terms: terms,
      items: items,
      created_by: 'Saksham Garg',
      created_at: initialPO?.created_at || new Date().toISOString()
    };

    onSave(payload, andCreateChallan === true || andCreateChallan === 'challan');
  };

  return (
    <div className="process-po-form-container">
      {/* ========================================================================= */}
      {/* 1. TOP HEADER & WORKFLOW STATUS BAR                                       */}
      {/* ========================================================================= */}
      <div className="card border mb-3 shadow-sm" style={{ borderRadius: '10px', borderColor: '#e2e8f0', background: '#ffffff' }}>
        <div className="p-3 px-4 d-flex flex-wrap align-items-center justify-content-between gap-3">
          <div className="d-flex align-items-center gap-3">
            <button
              type="button"
              className="btn btn-light rounded-circle border shadow-sm d-flex align-items-center justify-content-center p-0"
              onClick={handleExit}
              title="Back to Process PO List"
              style={{ width: '38px', height: '38px', borderColor: '#e2e8f0', backgroundColor: '#ffffff', color: '#334155', flexShrink: 0 }}
            >
              <i className="ti ti-arrow-left fs-18"></i>
            </button>
            <div>
              <div className="d-flex align-items-center gap-2">
                <h5 className="mb-0 fw-bold text-dark fs-16">
                  {initialPO ? `Process PO #${poNumber}` : 'New Process PO'}
                </h5>
                {initialPO && (
                  isLocked ? (
                    <span
                      className="badge bg-white text-dark border px-2.5 py-1 fs-11 fw-semibold shadow-xs"
                      style={{ borderColor: '#cbd5e1' }}
                    >
                      <i className="ti ti-lock me-1 text-secondary"></i>Locked
                    </span>
                  ) : (
                    <span className={`badge px-2.5 py-1 fs-11 ${initialPO?.status === 'Sent to Vendor'
                      ? 'bg-primary-subtle text-primary border border-primary-subtle'
                      : initialPO?.status === 'Draft'
                        ? 'bg-light text-secondary border'
                        : 'bg-success-subtle text-success border border-success-subtle'
                      }`}>
                      {initialPO?.status || 'Draft'}
                    </span>
                  )
                )}
              </div>
              <p className="text-muted fs-11 mb-0">Job Work Procurement &amp; Fabric Dyeing Order</p>
            </div>
          </div>

          {initialPO && (
            <div className="d-flex align-items-center gap-2">
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm px-3 d-flex align-items-center gap-1.5 rounded-2 shadow-xs"
                onClick={() => onPrintPO && onPrintPO(initialPO)}
              >
                <i className="ti ti-printer fs-14"></i>
                <span>Print Slip</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* SECTION: PO PARAMETERS & ORDER DETAILS (PDF SECTION 3.1 & 3.2)             */}
      {/* ========================================================================= */}
      <div className="card border mb-4 shadow-sm" style={{ borderRadius: '10px', borderColor: '#e2e8f0', background: '#ffffff' }}>
        <div className="p-3 px-4 border-bottom d-flex flex-wrap align-items-center justify-content-between gap-3" style={{ background: '#fafbfc' }}>
          <div className="d-flex align-items-center gap-2.5">
            <div className="rounded-circle d-flex align-items-center justify-content-center" style={{ width: '32px', height: '32px', background: 'rgba(79, 70, 229, 0.1)', color: '#4f46e5' }}>
              <i className="ti ti-file-description fs-16"></i>
            </div>
            <div>
              <h6 className="mb-0 fw-bold text-dark fs-14">PO Parameters &amp; Order Association</h6>
              <p className="text-muted fs-11 mb-0">PO Number, Date, Issue Date, Job Work Vendor &amp; optional Sales Order Link</p>
            </div>
          </div>

          {!isLocked && isReadOnly && editingSection !== 'header' && (
            <button
              type="button"
              className="btn btn-light btn-sm border text-dark px-2.5 py-1 rounded fs-12 fw-semibold"
              onClick={() => setEditingSection('header')}
            >
              <i className="ti ti-edit me-1"></i> Edit Header
            </button>
          )}
          {!isLocked && isReadOnly && editingSection === 'header' && (
            <button
              type="button"
              className="btn btn-success btn-sm px-2.5 py-1 rounded fs-12 fw-semibold"
              onClick={() => setEditingSection(null)}
            >
              <i className="ti ti-check me-1"></i> Done
            </button>
          )}
        </div>

        <div className="p-4">
          {/* Row 1 (FIRST): Vendor Type Selection, Vendor & Sales Order Association */}
          <div className="row g-3 mb-3 pb-3 border-bottom" style={{ borderColor: '#f1f5f9' }}>
            {/* Vendor Panel */}
            <div className="col-12 col-lg-6">
              <div
                className="p-3 border rounded-3 h-100 d-flex flex-column justify-content-between shadow-xs"
                style={{ background: '#f8fafc', borderColor: '#e2e8f0' }}
              >
                <div>
                  {/* Vendor Type Selection (Filter vendors based on Vendor / Process Order Type) */}
                  <div className="mb-2.5">
                    <div className="d-flex align-items-center justify-content-between mb-1">
                      <label className="form-label fs-12 fw-semibold text-secondary mb-0 d-flex align-items-center gap-1.5">
                        <i className="ti ti-settings-cog text-primary fs-14"></i>
                        <span>Vendor Type</span>
                        <span className="text-danger">*</span>
                      </label>
                      <span className="badge bg-primary-subtle text-primary border border-primary-subtle fs-11 fw-semibold">
                        {displayedVendors.length} {processType ? (processType === 'All Processes' ? '' : `${processType} `) : ''}Vendor{displayedVendors.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <select
                      className="form-select form-select-sm bg-white fs-13 fw-semibold text-dark"
                      style={{ borderColor: '#cbd5e1', height: '36px', borderRadius: '8px' }}
                      value={processType}
                      disabled={!isSectionEditable('header')}
                      onChange={(e) => handleProcessTypeChange(e.target.value)}
                    >
                      <option value="">-- Select Vendor Type --</option>
                      {(() => {
                        const baseTypes = ['Dyeing', 'Printing', 'Processing', 'Embroidery', 'Washing', 'Stitching / Job Worker'];
                        const seen = new Set(baseTypes.map(t => t.toLowerCase()));
                        const dynamicTypes = [...baseTypes];
                        (vendorList || []).forEach(v => {
                          getVendorTypes(v).forEach(t => {
                            const clean = String(t || '').trim();
                            if (clean && clean.toLowerCase() !== 'all processes' && !seen.has(clean.toLowerCase())) {
                              seen.add(clean.toLowerCase());
                              dynamicTypes.push(clean);
                            }
                          });
                        });
                        if (processType && processType !== 'All Processes' && !seen.has(processType.toLowerCase())) {
                          dynamicTypes.push(processType);
                        }
                        return dynamicTypes.map(t => (
                          <option key={t} value={t}>{t}</option>
                        ));
                      })()}
                      <option value="All Processes">All Processes</option>
                    </select>
                  </div>

                  {/* Vendor Selection */}
                  <div className="d-flex align-items-center justify-content-between mb-1.5">
                    <label className="form-label fs-12 fw-bold text-dark mb-0 d-flex align-items-center gap-1.5">
                      <i className="ti ti-building-store fs-15 text-primary"></i>
                      <span>{processType ? (processType === 'All Processes' ? 'Job Work Vendor' : `${processType} Vendor`) : 'Vendor'}</span>
                      <span className="text-danger">*</span>
                    </label>
                    <div className="d-flex align-items-center gap-2">
                      <button
                        type="button"
                        className="btn btn-sm btn-link p-0 text-muted text-decoration-none fs-11 d-flex align-items-center gap-1"
                        onClick={() => setShowAllVendors(!showAllVendors)}
                        title={showAllVendors ? (processType ? `Filter to ${processType} vendors only` : 'Filter vendors') : `Show all ${vendorList.length} vendors`}
                      >
                        <i className={`ti ti-${showAllVendors ? 'filter' : 'list'} fs-12`}></i>
                        <span>{showAllVendors ? (processType ? `Show only ${processType}` : 'Filter by Type') : `Show All (${vendorList.length})`}</span>
                      </button>
                      {isSectionEditable('header') && (
                        <button
                          type="button"
                          className="btn btn-sm btn-link p-0 text-primary text-decoration-none fs-12 fw-semibold d-flex align-items-center gap-1"
                          onClick={() => setShowInlineVendorModal(true)}
                        >
                          <i className="ti ti-plus fs-13"></i>
                          <span>New Vendor</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <select
                    className="form-select form-select-sm bg-white fs-13"
                    style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '8px', color: '#0f172a' }}
                    value={vendorName}
                    disabled={!isSectionEditable('header')}
                    onChange={(e) => {
                      setVendorName(e.target.value);
                      const matched = vendorList.find((v) => (v.name || v.vendorName) === e.target.value);
                      if (matched) setVendorId(matched.id || '');
                    }}
                  >
                    <option value="" style={{ color: '#0f172a' }}>
                      -- Select {processType ? (processType === 'All Processes' ? 'Vendor' : `${processType} Vendor`) : 'Vendor'} --
                    </option>
                    {vendorName && !displayedVendors.some(v => (v.name || v.vendorName) === vendorName) && (
                      <option value={vendorName} style={{ color: '#0f172a' }}>
                        {vendorName} (Currently Selected)
                      </option>
                    )}
                    {displayedVendors.length === 0 ? (
                      <option value="" disabled>
                        {processType ? `No ${processType} vendors found in Vendor Master (${vendorList.length} total vendors)` : `No vendors found in Vendor Master (${vendorList.length} total vendors)`}
                      </option>
                    ) : (
                      displayedVendors.map((v) => {
                        return (
                          <option key={v.id || v.name} value={v.name || v.vendorName} style={{ color: '#0f172a' }}>
                            {v.name || v.vendorName}
                          </option>
                        );
                      })
                    )}
                  </select>
                </div>
                <div className="mt-2 text-muted fs-11 d-flex align-items-center justify-content-between">
                  <span className="d-flex align-items-center gap-1">
                    <i className="ti ti-info-circle fs-13 text-secondary"></i>
                    <span>
                      {!processType || processType === 'All Processes' || showAllVendors
                        ? `Listing all ${vendorList.length} vendors from Vendor Master`
                        : `Filtered to ${processType} vendors (${displayedVendors.length} of ${vendorList.length})`}
                    </span>
                  </span>
                  {!showAllVendors && processType && processType !== 'All Processes' && (
                    <button
                      type="button"
                      className="btn btn-link p-0 fs-11 text-primary text-decoration-none"
                      onClick={() => setShowAllVendors(true)}
                    >
                      Bypass filter
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Sales Order / Customer Panel */}
            <div className="col-12 col-lg-6">
              <div
                className="p-3 border rounded-3 h-100 d-flex flex-column justify-content-between shadow-xs"
                style={{ background: '#f8fafc', borderColor: '#e2e8f0' }}
              >
                <div>
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <label className="form-label fs-12 fw-bold text-dark mb-0 d-flex align-items-center gap-1.5">
                      <i className="ti ti-link fs-15 text-primary"></i>
                      <span>Sales Order Association</span>
                    </label>

                    <div
                      className="form-check form-switch mb-0 d-inline-flex align-items-center gap-2 px-2.5 py-1 rounded-pill"
                      style={{
                        backgroundColor: !isOrderLinked ? '#eef2ff' : '#ffffff',
                        border: !isOrderLinked ? '1.5px solid #5b47fb' : '1.5px solid #6366f1',
                        cursor: isSectionEditable('header') ? 'pointer' : 'not-allowed'
                      }}
                    >
                      <input
                        className="form-check-input m-0"
                        type="checkbox"
                        role="switch"
                        id="linkOrderSwitch"
                        style={{
                          width: '34px',
                          height: '18px',
                          cursor: 'pointer',
                          borderColor: '#5b47fb',
                          backgroundColor: !isOrderLinked ? '#5b47fb' : '#e2e8f0'
                        }}
                        checked={!isOrderLinked}
                        disabled={!isSectionEditable('header')}
                        onChange={(e) => {
                          const useCustom = e.target.checked;
                          setIsOrderLinked(!useCustom);
                          if (useCustom) {
                            setLinkedOrderId('');
                            setLinkedOrderIds([]);
                          }
                        }}
                      />
                      <label
                        className="form-check-label fs-11 fw-bold cursor-pointer mb-0"
                        style={{ color: '#4338ca' }}
                        htmlFor="linkOrderSwitch"
                      >
                        {!isOrderLinked ? 'Custom' : 'Link'}
                      </label>
                    </div>
                  </div>

                  {isOrderLinked ? (
                    <div>
                      <select
                        className="form-select form-select-sm bg-white fs-13"
                        style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '8px' }}
                        value=""
                        disabled={!isSectionEditable('header')}
                        onChange={(e) => handleSelectOrder(e.target.value)}
                      >
                        <option value="">
                          {linkedOrderIds.length > 0
                            ? '+ Add Another Sales Order...'
                            : '-- Select Sales Order(s) to Link --'}
                        </option>
                        {availableSalesOrders.length === 0 ? (
                          <option value="" disabled>No active sales orders found</option>
                        ) : (
                          availableSalesOrders.map(ord => {
                            const styleLabel = ord.styleName || (Array.isArray(ord.styles) ? ord.styles.filter(Boolean).join(', ') : '') || ord.id;
                            return (
                              <option key={ord.id} value={ord.id} disabled={linkedOrderIds.includes(ord.id)}>
                                {styleLabel}{ord.customer ? ` — ${ord.customer}` : ''}{linkedOrderIds.includes(ord.id) ? ' ✓' : ''}
                              </option>
                            );
                          })
                        )}
                      </select>
                      {linkedOrderIds.length > 0 && (
                        <div className="d-flex flex-wrap gap-1.5 mt-2">
                          {linkedOrderIds.map((oid) => {
                            const ord = availableSalesOrders.find((o) => o.id === oid);
                            const isActive = linkedOrderId === oid;
                            return (
                              <span
                                key={oid}
                                onClick={() => setLinkedOrderId(oid)}
                                className={`badge d-inline-flex align-items-center gap-1 px-2.5 py-1.5 rounded-pill fs-11 ${isActive
                                  ? 'bg-primary text-white'
                                  : 'bg-white text-dark border border-primary-subtle'
                                  }`}
                                style={{ cursor: 'pointer' }}
                                title="Click to view requirements for this order"
                              >
                                <span>{ord?.styleName || (Array.isArray(ord?.styles) && ord.styles.filter(Boolean).join(', ')) || ord?.customer || oid}</span>
                                {isSectionEditable('header') && (
                                  <i
                                    className="ti ti-x ms-1"
                                    style={{ cursor: 'pointer' }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRemoveLinkedOrder(oid);
                                    }}
                                  ></i>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div>
                      <input
                        type="text"
                        className="form-control form-control-sm bg-white fs-13"
                        placeholder="Enter custom brand or customer reference (e.g. Zara, FabIndia)..."
                        style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '8px' }}
                        value={customerBrandName}
                        disabled={!isSectionEditable('header')}
                        onChange={(e) => setCustomerBrandName(e.target.value)}
                      />
                    </div>
                  )}
                </div>

                <div className="mt-2 text-muted fs-11 d-flex align-items-center gap-1">
                  <i className="ti ti-info-circle fs-13 text-secondary"></i>
                  <span>
                    {isOrderLinked
                      ? 'Select one or multiple Sales Orders, or toggle to Custom for manual entry'
                      : 'Custom brand / customer reference (toggle off to link Sales Orders)'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Row 2: 4 Primary PO Parameters from PDF Section 3.1 with Auto-Generate */}
          <div className="row g-3">
            {/* Process PO Number */}
            <div className="col-12 col-sm-6 col-lg-3">
              <label className="form-label fs-12 fw-semibold text-secondary mb-1.5 d-flex align-items-center gap-1">
                <span>Process PO Number</span>
                <span className="text-danger">*</span>
              </label>
              <input
                type="text"
                className="form-control form-control-sm bg-light font-monospace fw-bold text-dark fs-13"
                style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '8px', cursor: 'not-allowed' }}
                placeholder="e.g. DYE-7613"
                value={poNumber}
                readOnly
              />
            </div>

            {/* PO Date */}
            <div className="col-12 col-sm-6 col-lg-3">
              <label className="form-label fs-12 fw-semibold text-secondary mb-1.5 d-flex align-items-center gap-1">
                <span>PO Date</span>
                <span className="text-danger">*</span>
              </label>
              <input
                type="date"
                className="form-control form-control-sm bg-white fs-13"
                style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '8px' }}
                value={date}
                disabled={!isSectionEditable('header')}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>

            {/* Issue Date */}
            <div className="col-12 col-sm-6 col-lg-3">
              <label className="form-label fs-12 fw-semibold text-secondary mb-1.5">
                Issue Date
              </label>
              <input
                type="date"
                className="form-control form-control-sm bg-white fs-13"
                style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '8px' }}
                value={issueDate}
                disabled={!isSectionEditable('header')}
                onChange={(e) => setIssueDate(e.target.value)}
              />
            </div>

            {/* Target Delivery Date (PDF Section 3.1) */}
            <div className="col-12 col-sm-6 col-lg-3">
              <label className="form-label fs-12 fw-semibold text-secondary mb-1.5">
                Target Delivery Date
              </label>
              <input
                type="date"
                className="form-control form-control-sm bg-white fs-13"
                style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '8px' }}
                value={deliveryDate}
                disabled={!isSectionEditable('header')}
                onChange={(e) => setDeliveryDate(e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Linked Sales Order Item Selection Matrix — Renders one box per selected Sales Order */}
      {isOrderLinked && (linkedOrderIds.length > 0 ? linkedOrderIds : (linkedOrderId ? [linkedOrderId] : [])).map((oid, ordIdx) => {
        const ordObj = availableSalesOrders.find((o) => o.id === oid);
        if (!ordObj) return null;
        const ordAlert = getOrderWidthAlert(oid);
        const rawOrdItems = isStyleCombined(ordIdx)
          ? (ordObj.items || [])
          : (ordObj.separateItems || ordObj.items || []);
        const ordItems = rawOrdItems.filter(
          (ordIt) =>
            !processType ||
            processType === 'All Processes' ||
            !ordIt.process ||
            ordIt.process.toLowerCase() === processType.toLowerCase()
        );
        const selectedCount = ordItems.filter((ordIt) => isOrderRequirementSelected(ordIt)).length;

        return (
          <div key={`linked-ord-card-${oid}`} className="card border mb-4 shadow-sm" style={{ borderRadius: '10px', borderColor: '#e2e8f0', background: '#ffffff' }}>
            <div className="p-4">
              {ordAlert ? (
                <div className="alert alert-danger d-flex align-items-center justify-content-between gap-2 mb-0 py-2.5 px-3 fs-12 fw-semibold" role="alert">
                  <div className="d-flex align-items-center gap-2">
                    <i className="ti ti-alert-triangle fs-16"></i>
                    <span>{ordAlert}</span>
                  </div>
                  <span className="badge bg-white text-danger border border-danger-subtle fs-11">{oid}</span>
                </div>
              ) : (
                <div className="p-3 border rounded-3 bg-light" style={{ borderColor: '#e2e8f0' }}>
                  <div className="d-flex align-items-center justify-content-between mb-2 flex-wrap gap-2">
                    <div className="d-flex align-items-center gap-2">
                      <span className="fs-12 fw-bold text-dark d-flex align-items-center gap-1.5">
                        <i className="ti ti-clipboard-list text-primary"></i>
                        Fabric Requirements for {ordObj.id} ({ordObj.customer})
                      </span>
                      {selectedCount > 0 && (
                        <span className="badge bg-success-subtle text-success border border-success-subtle fs-11">
                          ✓ {selectedCount} Selected &amp; Added
                        </span>
                      )}
                    </div>
                    <div className="d-flex align-items-center gap-2 flex-wrap">
                      <div className="btn-group btn-group-xs p-0.5 bg-white border rounded-2" style={{ borderColor: '#cbd5e1' }} title="Combine articles with same Fabric, Color & Width">
                        <button
                          type="button"
                          className={`btn btn-xs px-2 py-0.5 fs-11 rounded-1 ${isStyleCombined(ordIdx) ? 'btn-primary text-white fw-semibold' : 'btn-light text-secondary border-0'}`}
                          onClick={() => setStyleCombined(ordIdx, true)}
                        >
                          Combine Same
                        </button>
                        <button
                          type="button"
                          className={`btn btn-xs px-2 py-0.5 fs-11 rounded-1 ${!isStyleCombined(ordIdx) ? 'btn-primary text-white fw-semibold' : 'btn-light text-secondary border-0'}`}
                          onClick={() => setStyleCombined(ordIdx, false)}
                        >
                          Keep Separate
                        </button>
                      </div>
                      {selectedCount > 0 && (
                        <button
                          type="button"
                          className="btn btn-xs btn-outline-secondary py-0.5 px-2 fs-11 rounded d-flex align-items-center gap-1 shadow-xs"
                          onClick={() => setHideSelectedRequirements(prev => !prev)}
                        >
                          <i className={`ti ${hideSelectedRequirements ? 'ti-eye' : 'ti-eye-off'} fs-12`}></i>
                          <span>{hideSelectedRequirements ? `Show Hidden (${selectedCount})` : 'Hide Selected'}</span>
                        </button>
                      )}
                      <span className="badge bg-white text-secondary border fs-11">
                        Required vs Received Balance
                      </span>
                    </div>
                  </div>
                  <div className="table-responsive bg-white rounded-2 border" style={{ borderColor: '#cbd5e1' }}>
                    <table className="table table-sm table-bordered table-hover align-middle mb-0 fs-12">
                      <thead style={{ background: '#f8fafc', fontSize: '10.5px' }}>
                        <tr className="text-muted text-uppercase">
                          <th className="py-2 px-3">Style</th>
                          <th className="py-2 px-3">Fabric Quality</th>
                          <th className="py-2 px-3">Color</th>
                          <th className="py-2 px-3">Article</th>
                          <th className="py-2 px-3 text-center">Process</th>
                          <th className="py-2 px-3 text-center">Width</th>
                          <th className="py-2 px-3 text-center" style={{ minWidth: '110px' }}>Rate (₹)</th>
                          <th className="py-2 px-3 text-end">Required (Pcs)</th>
                          <th className="py-2 px-3 text-end">Already Received (Pcs)</th>
                          <th className="py-2 px-3 text-end">Pending (Pcs)</th>
                          <th className="py-2 px-3 text-center">Status</th>
                          <th className="py-2 px-3 text-center">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ordItems.length === 0 ? (
                          <tr>
                            <td colSpan={12} className="text-center py-3 text-muted fs-12">
                              No fabric requirements found in Order {ordObj.id}{processType && processType !== 'All Processes' ? ` for ${processType}` : ''}.
                              {rawOrdItems.length > 0 && (
                                <span className="ms-1 text-secondary">
                                  (Found processes: {Array.from(new Set(rawOrdItems.map(x => x.process || 'None'))).join(', ')})
                                </span>
                              )}
                            </td>
                          </tr>
                        ) : (hideSelectedRequirements && ordItems.every(it => isOrderRequirementSelected(it) && getOrderRequirementProgress(it, ordItems).isCompleted)) ? (
                          <tr>
                            <td colSpan={12} className="text-center py-4 bg-success bg-opacity-10">
                              <div className="d-flex flex-column align-items-center gap-1">
                                <i className="ti ti-circle-check text-success fs-24"></i>
                                <span className="fw-semibold text-dark fs-13">All fabric requirements for {ordObj.id} have been selected!</span>
                                <span className="text-muted fs-11">Selected items have been added to the Fabric &amp; Processing Line Items table below.</span>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          ordItems.map((ordIt, iIdx) => {
                            const isSelected = isOrderRequirementSelected(ordIt);
                            const progress = getOrderRequirementProgress(ordIt, ordItems);
                            const reqM = progress.required || parseFloat(ordIt.reqMeters) || 0;
                            const procM = progress.processed || 0;
                            const pendM = progress.pending;
                            const reqPcs = progress.requiredPcs || parseInt(ordIt.pcs, 10) || 0;
                            const procPcs = progress.processedPcs || 0;
                            const pendPcs = progress.pendingPcs ?? Math.max(0, reqPcs - procPcs);
                            const isDone = progress.isCompleted;
                            if (hideSelectedRequirements && isSelected && isDone) return null;
                            const isCombinedRow = isStyleCombined(ordIdx) && (
                              (Array.isArray(ordIt.articlesList) && ordIt.articlesList.length > 1) ||
                              String(ordIt.article || '').includes('+')
                            );
                            const pcsVal = parseInt(ordIt.pcs, 10) || 0;
                            const widthReqEntries = ordIt.widthReqMap && Object.keys(ordIt.widthReqMap).length > 1
                              ? Object.entries(ordIt.widthReqMap)
                              : null;
                            const getWidthSpecificProgress = (wKey, wReqVal) => {
                              const wClean = String(wKey || '').replace(/"/g, '').trim().toLowerCase();
                              const wProc = (items || []).reduce((sum, it) => {
                                if (!doesPoItemCoverOrderReq(it, ordIt)) return sum;
                                const itW = String(it.width || '').replace(/"/g, '').trim().toLowerCase();
                                if (itW && itW !== wClean) return sum;
                                const qty = parseFloat(it.quantity_meters) || 0;
                                if (qty <= 0) return sum;
                                const peers = ordItems.filter(p => doesPoItemCoverOrderReq(it, p));
                                if (peers.length <= 1) return sum + qty;
                                let remaining = qty;
                                let allocated = 0;
                                peers.forEach((p, pIdx) => {
                                  const pWReq = Number(p?.widthReqMap?.[wKey] ?? p?.requiredMeters ?? p?.reqMeters ?? 0) || 0;
                                  const take = pIdx === peers.length - 1 ? remaining : Math.min(pWReq, remaining);
                                  remaining = Math.max(0, remaining - take);
                                  if (p === ordIt || (p?.id && ordIt?.id && p.id === ordIt.id)) allocated += take;
                                });
                                return sum + allocated;
                              }, 0);
                              const wPend = wReqVal > 0 ? Math.max(0, Number((wReqVal - wProc).toFixed(2))) : 0;
                              return { proc: Number(wProc.toFixed(2)), pend: wPend };
                            };
                            const pendingWidthParts = widthReqEntries
                              ? widthReqEntries
                                  .map(([wKey, wReq]) => ({ wKey, ...getWidthSpecificProgress(wKey, Number(wReq)) }))
                                  .filter(x => x.pend > 0.01)
                              : null;
                            const isRowDone = reqPcs > 0
                              ? pendPcs <= 0
                              : (widthReqEntries ? pendingWidthParts.length === 0 : isDone);
                            const hasRowPending = reqPcs > 0
                              ? pendPcs > 0
                              : (widthReqEntries ? pendingWidthParts.length > 0 : pendM > 0.01);

                            return (
                              <tr
                                key={`${oid}-req-${iIdx}`}
                                className={isDone ? 'table-light text-muted' : 'bg-white'}
                              >
                                <td className="px-3 py-2 fw-semibold text-dark text-uppercase" style={{ fontSize: '11.5px' }}>
                                  {ordIt.style || ordObj.styleName || '—'}
                                </td>
                                <td className="px-3 py-2 fw-medium text-dark text-uppercase" style={{ fontSize: '11.5px' }}>
                                  {ordIt.fabric || '—'}
                                </td>
                                <td className="px-3 py-2">
                                  <div className="d-inline-flex align-items-center gap-1.5">
                                    <span
                                      style={{
                                        width: '10px',
                                        height: '10px',
                                        borderRadius: '2px',
                                        backgroundColor: ordIt.colorHex || '#cbd5e1',
                                        border: '1px solid rgba(0,0,0,0.15)',
                                        display: 'inline-block',
                                        flexShrink: 0
                                      }}
                                    />
                                    <span className="fw-medium text-dark text-uppercase" style={{ fontSize: '11.5px' }}>
                                      {ordIt.color || '—'}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-3 py-2">
                                  <div className="d-inline-flex align-items-center gap-1.5 flex-wrap">
                                    <span
                                      className={`fw-bold text-uppercase ${isCombinedRow ? 'text-primary' : 'text-dark'}`}
                                      style={{ fontSize: '11.5px' }}
                                    >
                                      {ordIt.article || '—'}
                                    </span>
                                    {pcsVal > 0 && (
                                      <span className="badge bg-light text-secondary border px-1.5 py-0.5 fs-10 fw-semibold">
                                        {pcsVal} pcs
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-3 py-2 text-center">
                                  {ordIt.process ? (
                                    <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1 fs-11 fw-semibold">
                                      {ordIt.process}
                                    </span>
                                  ) : (
                                    <span className="text-muted fs-11">—</span>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-center fw-medium text-dark">
                                  {widthReqEntries ? (
                                    <div className="d-flex flex-column align-items-center gap-1">
                                      {widthReqEntries.map(([wKey]) => (
                                        <span key={wKey} style={{ lineHeight: '20px' }}>{wKey}&quot;</span>
                                      ))}
                                    </div>
                                  ) : (
                                    ordIt.width ? `${ordIt.width}"` : '—'
                                  )}
                                </td>
                                <td className="px-3 py-2 text-center">
                                  <div className="input-group input-group-sm" style={{ maxWidth: '105px', margin: '0 auto' }}>
                                    <span className="input-group-text bg-white px-1.5 fs-11 text-muted">₹</span>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      placeholder="Rate"
                                      className="form-control form-control-sm bg-white text-end fs-12 fw-semibold px-1.5 no-spinner"
                                      style={{ borderColor: '#cbd5e1', height: '28px' }}
                                      value={orderItemRates[ordIt.id] !== undefined ? orderItemRates[ordIt.id] : ''}
                                      disabled={isLocked || isDone}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setOrderItemRates(prev => ({ ...prev, [ordIt.id]: val }));
                                        if (isSelected) {
                                          const numRate = val !== '' ? (parseFloat(val) || 0) : '';
                                          setItems(prevItems => prevItems.map(it => {
                                            if (it.order_item_id !== ordIt.id) return it;
                                            const mtrs = parseFloat(it.quantity_meters) || 0;
                                            const dRate = parseFloat(it.dyeing_rate) || 0;
                                            const fRate = numRate !== '' ? numRate : 0;
                                            const totCost = fRate + dRate;
                                            return {
                                              ...it,
                                              fabric_rate: numRate,
                                              total_actual_cost: totCost,
                                              total_amount: mtrs > 0 ? Number((mtrs * totCost).toFixed(2)) : 0
                                            };
                                          }));
                                        }
                                      }}
                                    />
                                  </div>
                                </td>
                                <td className="px-3 py-2 text-end fw-bold text-dark font-monospace">
                                  {reqPcs > 0 ? (
                                    <div className="d-flex flex-column align-items-end">
                                      <span>{reqPcs} pcs</span>
                                      <span className="text-muted fw-normal" style={{ fontSize: '10px' }}>
                                        {widthReqEntries ? widthReqEntries.map(([wk, wv]) => `${wk}": ${Number(wv).toFixed(0)}m`).join(' / ') : `${reqM.toFixed(2)}m`}
                                      </span>
                                    </div>
                                  ) : (widthReqEntries ? (
                                    <div className="d-flex flex-column align-items-end gap-1">
                                      {widthReqEntries.map(([wKey, wReq]) => (
                                        <span key={wKey} style={{ lineHeight: '20px' }}>{Number(wReq).toFixed(2)}</span>
                                      ))}
                                    </div>
                                  ) : reqM.toFixed(2))}
                                </td>
                                <td className="px-3 py-2 text-end text-secondary font-monospace">
                                  {reqPcs > 0 ? (
                                    <div className="d-flex flex-column align-items-end">
                                      <span>{procPcs} pcs</span>
                                      <span className="text-muted fw-normal" style={{ fontSize: '10px' }}>{procM.toFixed(2)}m</span>
                                    </div>
                                  ) : (widthReqEntries ? (
                                    <div className="d-flex flex-column align-items-end gap-1">
                                      {widthReqEntries.map(([wKey, wReq]) => (
                                        <span key={wKey} style={{ lineHeight: '20px' }}>{getWidthSpecificProgress(wKey, Number(wReq)).proc.toFixed(2)}</span>
                                      ))}
                                    </div>
                                  ) : procM.toFixed(2))}
                                </td>
                                <td className="px-3 py-2 text-end fw-bold text-dark font-monospace">
                                  {reqPcs > 0 ? (
                                    <div className="d-flex flex-column align-items-end">
                                      <span className={pendPcs === 0 ? 'text-success' : 'text-dark'}>{pendPcs} pcs</span>
                                    </div>
                                  ) : (widthReqEntries ? (
                                    <div className="d-flex flex-column align-items-end gap-1">
                                      {widthReqEntries.map(([wKey, wReq]) => (
                                        <span key={wKey} style={{ lineHeight: '20px' }}>{getWidthSpecificProgress(wKey, Number(wReq)).pend.toFixed(2)}</span>
                                      ))}
                                    </div>
                                  ) : pendM.toFixed(2))}
                                </td>
                                <td className="px-3 py-2 text-center">
                                  {isRowDone ? (
                                    <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 fs-11 fw-semibold">
                                      ✓ Completed
                                    </span>
                                  ) : isSelected && hasRowPending ? (
                                    reqPcs > 0 ? (
                                      <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle px-2 py-1 fs-11 fw-semibold">
                                        Partial ({pendPcs} pcs Left)
                                      </span>
                                    ) : pendingWidthParts && pendingWidthParts.length > 0 ? (
                                      <div className="d-flex flex-column align-items-center gap-1">
                                        {pendingWidthParts.map((p) => (
                                          <span
                                            key={p.wKey}
                                            className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle px-2 py-0.5 fs-10 fw-semibold"
                                            style={{ whiteSpace: 'nowrap' }}
                                          >
                                            {p.wKey}&quot;: {p.pend.toFixed(2)}m Left
                                          </span>
                                        ))}
                                      </div>
                                    ) : (
                                      <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle px-2 py-1 fs-11 fw-semibold">
                                        Partial ({pendM.toFixed(2)}m Left)
                                      </span>
                                    )
                                  ) : isSelected ? (
                                    <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 fs-11 fw-semibold">
                                      ✓ Added to PO
                                    </span>
                                  ) : (procPcs > 0 || procM > 0) ? (
                                    <span className="badge bg-warning-subtle text-warning border border-warning-subtle px-2 py-1 fs-11 fw-semibold">
                                      Partial ({pendPcs} pcs Left)
                                    </span>
                                  ) : (
                                    <span className="badge bg-light text-secondary border px-2 py-1 fs-11 fw-medium">
                                      Not Ordered
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-center">
                                  {isRowDone ? (
                                    <span className="text-success fs-11 fw-semibold">✓ Done</span>
                                  ) : isSelected && hasRowPending ? (
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-outline-primary py-0 px-2 fs-11 fw-semibold shadow-xs"
                                      disabled={isLocked}
                                      onClick={() => handleSelectOrderItem({ ...ordIt, pendingMeters: pendM, isAddRemaining: true })}
                                      title={`Add remaining ${reqPcs > 0 ? `${pendPcs} pcs` : `${pendM.toFixed(2)}m`} to PO items below`}
                                    >
                                      <i className="ti ti-plus me-0.5"></i>Add Remaining
                                    </button>
                                  ) : isSelected ? (
                                    <button
                                      type="button"
                                      className="btn btn-link btn-sm text-success p-0 text-decoration-none fs-11 fw-bold"
                                      onClick={() => handleDeselectOrderItem(ordIt)}
                                      title="Click to remove from PO items below"
                                    >
                                      <i className="ti ti-check me-0.5"></i>Selected
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-outline-primary py-0 px-2.5 fs-11 fw-semibold shadow-xs"
                                      onClick={() => handleSelectOrderItem(ordIt)}
                                      title="Select this requirement and add to PO items below"
                                    >
                                      <i className="ti ti-plus me-1"></i>Select
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}

      {/* ========================================================================= */}
      {/* SECTION: FABRIC & PROCESSING LINE ITEMS (SQUISH-PROOF MIN-WIDTH 1440PX)   */}
      {/* ========================================================================= */}
      <div className="card border mb-4 shadow-sm" style={{ borderRadius: '10px', borderColor: '#e2e8f0', background: '#ffffff' }}>
        <div className="p-3 px-4 border-bottom d-flex flex-wrap align-items-center justify-content-between gap-3" style={{ background: '#fafbfc' }}>
          <div className="d-flex align-items-center gap-2.5">
            <div className="rounded-circle d-flex align-items-center justify-content-center" style={{ width: '32px', height: '32px', background: 'rgba(59, 130, 246, 0.1)', color: '#2563eb' }}>
              <i className="ti ti-layers-linked fs-16"></i>
            </div>
            <div>
              <h6 className="mb-0 fw-bold text-dark fs-14">Fabric &amp; Processing Line Items</h6>
              <p className="text-muted fs-11 mb-0">Bi-directional calculation, shrinkage %, dyeing rate recommendation &amp; swatch</p>
            </div>
          </div>

          <div className="d-flex align-items-center gap-2">
            {!isLocked && isSectionEditable('items') && (
              <button
                type="button"
                className="btn btn-primary btn-sm px-3 rounded-2 d-flex align-items-center gap-1.5 shadow-xs"
                onClick={addItemRow}
              >
                <i className="ti ti-plus fs-14"></i>
                <span>Add Manual Line Item</span>
              </button>
            )}

            {!isLocked && isReadOnly && editingSection !== 'items' && (
              <button
                type="button"
                className="btn btn-light btn-sm border text-dark px-2.5 py-1 rounded fs-12 fw-semibold"
                onClick={() => setEditingSection('items')}
              >
                <i className="ti ti-edit me-1"></i> Edit Items
              </button>
            )}
            {!isLocked && isReadOnly && editingSection === 'items' && (
              <button
                type="button"
                className="btn btn-success btn-sm px-2.5 py-1 rounded fs-12 fw-semibold"
                onClick={() => setEditingSection(null)}
              >
                <i className="ti ti-check me-1"></i> Done
              </button>
            )}
          </div>
        </div>

        <div className="p-0">
          {/* Table Responsive Wrapper with Min-Width Guarantee */}
          <div className="table-responsive" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <style>{`
              .line-items-po-table th,
              .line-items-po-table td {
                padding: 6px 5px !important;
                vertical-align: middle;
              }
              .line-items-po-table input.form-control,
              .line-items-po-table select.form-select {
                padding-left: 6px !important;
                padding-right: 6px !important;
                font-size: 12px !important;
              }
              .line-items-po-table input::-webkit-outer-spin-button,
              .line-items-po-table input::-webkit-inner-spin-button {
                -webkit-appearance: none !important;
                margin: 0 !important;
              }
              .line-items-po-table input[type=number] {
                -moz-appearance: textfield !important;
              }
              .line-items-po-table .form-select-clean {
                background-position: right 4px center !important;
                background-size: 9px 7px !important;
                padding-right: 18px !important;
                padding-left: 6px !important;
              }
            `}</style>
            <table
              className="table table-bordered align-middle mb-0 line-items-po-table"
              style={{ minWidth: '1220px', width: '100%', fontSize: '12px' }}
            >
              <thead style={{ background: '#f8fafc' }}>
                <tr style={{ color: '#475569', fontSize: '10.5px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                  <th className="text-center py-2 text-nowrap" style={{ width: '32px' }}>#</th>
                  <th style={{ minWidth: '145px' }}>
                    <div className="d-flex align-items-center justify-content-between gap-1 text-nowrap">
                      <span>FABRIC *</span>
                      {!isLocked && isSectionEditable('items') && (
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 text-primary text-decoration-none"
                          style={{ fontSize: '10.5px' }}
                          onClick={() => setShowInlineFabricModal(true)}
                        >
                          + New
                        </button>
                      )}
                    </div>
                  </th>
                  <th style={{ minWidth: '135px' }}>
                    <div className="d-flex align-items-center justify-content-between gap-1 text-nowrap">
                      <span>COLOR *</span>
                      {!isLocked && isSectionEditable('items') && (
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 text-primary text-decoration-none"
                          style={{ fontSize: '10.5px' }}
                          onClick={() => {
                            setActiveColorRowIndex(0);
                            setShowInlineColorModal(true);
                          }}
                        >
                          + New
                        </button>
                      )}
                    </div>
                  </th>
                  <th className="text-nowrap" style={{ minWidth: '105px' }}>ARTICLE</th>
                  <th className="text-nowrap" style={{ minWidth: '116px' }}>WIDTH</th>
                  <th className="text-center text-nowrap" style={{ minWidth: '74px' }} title="Average fabric required per garment piece in metres (e.g. 2.60)">
                    CONSUMP-<br />TION <span style={{ fontSize: '9.5px', fontWeight: 600 }}>(M)</span>
                  </th>
                  <th className="text-end text-dark text-nowrap" style={{ minWidth: '96px' }}>METRES *</th>
                  <th className="text-end text-dark text-nowrap" style={{ minWidth: '74px' }}>PIECES *</th>
                  <th className="text-end text-nowrap" style={{ minWidth: '76px' }}>
                    FAB RATE<br /><span style={{ fontSize: '9.5px', fontWeight: 600 }}>(₹)</span>
                  </th>
                  <th className="text-end text-nowrap" style={{ minWidth: '76px' }}>
                    DYE RATE<br /><span style={{ fontSize: '9.5px', fontWeight: 600 }}>(₹)</span>
                  </th>
                  <th className="text-end text-nowrap" style={{ minWidth: '88px' }}>
                    TOTAL/M<br /><span style={{ fontSize: '9.5px', fontWeight: 600 }}>(₹)</span>
                  </th>
                  <th className="text-end text-success text-nowrap" style={{ minWidth: '100px' }}>
                    TOTAL AMT<br /><span style={{ fontSize: '9.5px', fontWeight: 600 }}>(₹)</span>
                  </th>
                  <th className="text-center text-nowrap" style={{ width: '72px' }}>SWATCH</th>
                  {!isLocked && isSectionEditable('items') && (
                    <th className="text-center text-nowrap" style={{ width: '54px' }}>ACTION</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={!isLocked && isSectionEditable('items') ? 14 : 13} className="text-center py-5 bg-white">
                      <div className="py-4">
                        <div className="rounded-circle bg-light d-inline-flex align-items-center justify-content-center p-3 mb-2 text-muted" style={{ width: '54px', height: '54px' }}>
                          <i className="ti ti-layers-linked fs-24"></i>
                        </div>
                        <h6 className="fw-semibold text-dark fs-14 mb-1">No Line Items Added Yet</h6>
                        <p className="text-muted fs-12 mb-3">Click "+ Add Manual Line Item" or select requirements from a linked Sales Order above.</p>
                        {!isLocked && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm px-3 shadow-xs"
                            onClick={addItemRow}
                          >
                            <i className="ti ti-plus me-1"></i> Add First Line Item
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  items.map((item, idx) => {
                    const rowWidthOptions = getAvailableWidthsForItem(item);
                    const filteredFabrics = getFilteredFabrics(item);
                    const filteredColors = getFilteredColors(item);
                    const filteredArticles = getFilteredArticles(item);
                    const isOrderRowLocked = Boolean(item.order_item_id && !item.isManual);
                    const canEditRowDetails = isSectionEditable('items') && !isOrderRowLocked;

                    return (
                      <tr key={item.id || idx}>
                        <td className="text-center fw-bold text-muted">
                          <div>{idx + 1}</div>
                          {isOrderRowLocked && (
                            <span className="badge bg-light text-secondary border px-1 py-0" style={{ fontSize: '9px' }} title="Locked from Sales Order">
                              <i className="ti ti-lock" style={{ fontSize: '9px' }}></i>
                            </span>
                          )}
                        </td>

                        {/* Fabric Quality from Master (Search Narrowing via PDF Section 3.2) */}
                        <td>
                          <select
                            className={`form-select form-select-sm fs-13 w-100 form-select-clean ${canEditRowDetails ? 'bg-white' : 'bg-light'}`}
                            value={item.fabric_id || ''}
                            disabled={!canEditRowDetails}
                            style={{ borderColor: '#cbd5e1', height: '36px' }}
                            onChange={(e) => {
                              const f = fabricList.find(fab => fab.id === e.target.value);
                              if (f) {
                                const fabWidths = Array.isArray(f.widths) ? f.widths.map(w => String(w).replace(/"/g, '')) : [];
                                const curW = String(item.width || '').replace(/"/g, '');
                                const nextWidth = fabWidths.includes(curW) ? curW : (fabWidths.length === 1 ? fabWidths[0] : '');
                                updateItem(idx, {
                                  fabric_id: f.id,
                                  fabric_name: f.name,
                                  width: nextWidth,
                                  shrinkage_percent: f.shrinkage || 4.0
                                });
                              } else {
                                updateItem(idx, { fabric_id: '', fabric_name: '', width: '' });
                              }
                            }}
                          >
                            <option value="">Select Fabric Quality</option>
                            {item.fabric_id && !filteredFabrics.some(fab => fab.id === item.fabric_id) && (
                              <option value={item.fabric_id}>{item.fabric_name || item.fabric_id}</option>
                            )}
                            {filteredFabrics.map(fab => (
                              <option key={fab.id} value={fab.id}>{fab.name}</option>
                            ))}
                          </select>
                          {selectedStyles.filter(Boolean).length > 1 ? (
                            <div className="d-flex align-items-center gap-1 mt-1 text-nowrap">
                              <span className="text-muted fs-11">Style:</span>
                              <select
                                className="form-select form-select-xs border-0 p-0 fs-11 fw-semibold text-dark bg-transparent"
                                style={{ outline: 'none', cursor: 'pointer', maxWidth: '140px' }}
                                value={item.style_name || selectedStyles[0] || ''}
                                disabled={!canEditRowDetails}
                                onChange={(e) => updateItem(idx, { style_name: e.target.value })}
                              >
                                {selectedStyles.filter(Boolean).map(st => (
                                  <option key={st} value={st}>{st}</option>
                                ))}
                              </select>
                            </div>
                          ) : (
                            Boolean((item.style_name || selectedStyles[0]) && (item.style_name || selectedStyles[0]) !== 'Standard') && (
                              <div className="d-flex align-items-center flex-wrap gap-1.5 text-muted fs-11 mt-1" title={item.style_name || selectedStyles[0]}>
                                <span>
                                  Style: <strong className="text-dark">{item.style_name || selectedStyles[0]}</strong>
                                </span>
                                {(item.process || item.process_type || processType) && (
                                  <span className="badge bg-info-subtle text-info border border-info-subtle fs-10 fw-semibold">
                                    {item.process || item.process_type || processType}
                                  </span>
                                )}
                              </div>
                            )
                          )}
                        </td>

                        {/* Color Shade from Master (Search Narrowing via PDF Section 3.2) */}
                        <td>
                          <div className="d-flex align-items-center bg-white border rounded px-2 w-100" style={{ borderColor: '#cbd5e1', height: '36px' }}>
                            <span style={{ width: '16px', height: '16px', borderRadius: '3px', background: item.color_hex || '#cbd5e1', marginRight: '8px', border: '1px solid #999', flexShrink: 0 }} />
                            <select
                              className="border-0 p-0 fs-13 bg-transparent text-dark fw-medium w-100"
                              style={{ outline: 'none' }}
                              value={item.color_name || ''}
                              disabled={!canEditRowDetails}
                              onChange={(e) => {
                                const c = colorList.find(col => col.name === e.target.value);
                                if (c) {
                                  updateItem(idx, { color_id: c.id, color_name: c.name, color_hex: c.hex || '#cbd5e1' });
                                } else {
                                  updateItem(idx, { color_name: e.target.value });
                                }
                              }}
                            >
                              <option value="">Select Color</option>
                              {filteredColors.map(c => (
                                <option key={c.id || c.name} value={c.name}>{c.name}</option>
                              ))}
                            </select>
                          </div>
                        </td>

                        {/* Article from Master (Search Narrowing via PDF Section 3.2) */}
                        <td>
                          <select
                            className="form-select form-select-sm bg-white fs-13 w-100 form-select-clean"
                            style={{ borderColor: '#cbd5e1', height: '36px' }}
                            value={item.article_name || ''}
                            disabled={!canEditRowDetails}
                            onChange={(e) => updateItem(idx, { article_name: e.target.value })}
                          >
                            <option value="">Select Article</option>
                            {item.article_name && !filteredArticles.some(a => (a.name || a) === item.article_name) && (
                              <option value={item.article_name}>{item.article_name}</option>
                            )}
                            {filteredArticles.map(a => (
                              <option key={a.id || a.name} value={a.name}>{a.name}</option>
                            ))}
                          </select>
                        </td>

                        {/* Width (Order PO widths only for linked rows; editable only when >= 2 PO widths) */}
                        <td>
                          {(() => {
                            const wConsMap = getWidthConsMapForItem(item);
                            const orderWidthsForItem = getOrderWidthsForItem(item);
                            const isWidthEditable = item.order_item_id
                              ? (isSectionEditable('items') && orderWidthsForItem.length >= 2)
                              : canEditRowDetails;
                            const cleanCurW = String(item.width || '').includes(',')
                              ? String(item.width).split(',')[0].replace(/"/g, '').trim()
                              : String(item.width || '').replace(/"/g, '').trim();
                            return (
                              <select
                                className="form-select form-select-sm bg-white fs-13 w-100 form-select-clean"
                                style={{ borderColor: '#cbd5e1', height: '36px' }}
                                value={cleanCurW}
                                disabled={!isWidthEditable}
                                onChange={(e) => {
                                  const nextW = e.target.value;
                                  const nextCons = wConsMap[nextW];
                                  if (nextCons && parseFloat(nextCons) > 0) {
                                    updateItem(idx, {
                                      width: nextW,
                                      consumption_per_piece: Number(parseFloat(nextCons).toFixed(2))
                                    });
                                  } else {
                                    updateItem(idx, { width: nextW });
                                  }
                                }}
                              >
                                <option value="">Width</option>
                                {cleanCurW && !rowWidthOptions.some(w => String(w).replace(/"/g, '') === cleanCurW) && (
                                  <option value={cleanCurW}>{cleanCurW}"</option>
                                )}
                                {rowWidthOptions.map(w => {
                                  const cleanW = String(w).replace(/"/g, '');
                                  const wCons = wConsMap[cleanW];
                                  return (
                                    <option key={cleanW} value={cleanW}>
                                      {cleanW}"{wCons ? ` (${wCons}m)` : ''}
                                    </option>
                                  );
                                })}
                              </select>
                            );
                          })()}
                        </td>

                        {/* Dynamic Consumption Formula Input (PDF Section 3.2) */}
                        <td>
                          <input
                            type="number"
                            step="0.01"
                            placeholder="m/pc"
                            className="form-control form-control-sm text-center bg-white fs-13 w-100"
                            style={{ borderColor: '#cbd5e1', height: '36px' }}
                            value={item.consumption_per_piece}
                            disabled={!canEditRowDetails}
                            title="Fabric consumption per piece in metres (e.g. 2.60)"
                            onChange={(e) => updateItem(idx, { consumption_per_piece: e.target.value })}
                          />
                        </td>

                        {/* Metres (PDF Section 3.2: entering metres auto-computes pieces) */}
                        <td>
                          <input
                            type="number"
                            step="any"
                            placeholder="0.00"
                            className="form-control form-control-sm text-end fw-semibold text-dark bg-white fs-13 w-100"
                            style={{ borderColor: '#cbd5e1', height: '36px' }}
                            value={item.quantity_meters}
                            disabled={!isSectionEditable('items')}
                            onChange={(e) => updateItem(idx, { quantity_meters: e.target.value })}
                          />
                          {(() => {
                            let reqM = parseFloat(item.required_meters) || 0;
                            let staticPending = null;
                            if (item.order_item_id) {
                              const cleanCurW = String(item.width || '').includes(',')
                                ? String(item.width).split(',')[0].replace(/"/g, '').trim()
                                : String(item.width || '').replace(/"/g, '').trim();
                              for (let oIdx = 0; oIdx < availableSalesOrders.length; oIdx++) {
                                const ord = availableSalesOrders[oIdx];
                                const activeList = isStyleCombined(oIdx) ? (ord.items || []) : (ord.separateItems || []);
                                const fallbackList = isStyleCombined(oIdx) ? (ord.separateItems || []) : (ord.items || []);
                                const matchIt = activeList.find(it => it.id === item.order_item_id) ||
                                  fallbackList.find(it => it.id === item.order_item_id);
                                if (matchIt) {
                                  const wReqVal = cleanCurW && matchIt.widthReqMap && matchIt.widthReqMap[cleanCurW] !== undefined
                                    ? Number(matchIt.widthReqMap[cleanCurW])
                                    : null;
                                  if (wReqVal !== null && !isNaN(wReqVal)) {
                                    reqM = wReqVal;
                                    const otherRowsForSame = (items || []).reduce((s, otherIt, otherIdx) => {
                                      if (otherIdx === idx) return s;
                                      if (!doesPoItemCoverOrderReq(otherIt, matchIt)) return s;
                                      const oW = String(otherIt.width || '').replace(/"/g, '').trim();
                                      if (oW && oW !== cleanCurW) return s;
                                      return s + (parseFloat(otherIt.quantity_meters) || 0);
                                    }, 0);
                                    staticPending = Math.max(0, Number((reqM - otherRowsForSame).toFixed(2)));
                                  } else {
                                    if (!reqM) reqM = parseFloat(matchIt.requiredMeters || 0) || 0;
                                    staticPending = getOrderRequirementProgress(matchIt, activeList).pending;
                                  }
                                  break;
                                }
                              }
                            }
                            if (staticPending === null || isNaN(staticPending)) {
                              staticPending = reqM;
                            }
                            if (reqM <= 0 && staticPending <= 0) return null;
                            staticPending = Math.max(0, staticPending);
                            return (
                              <div
                                className="text-muted text-end mt-1"
                                style={{ fontSize: '10.5px', lineHeight: 1.2, whiteSpace: 'nowrap' }}
                                title={`Required: ${reqM.toFixed(2)}m | Pending: ${staticPending.toFixed(2)}m`}
                              >
                                Pending: <strong className={staticPending === 0 ? 'text-success' : 'text-warning-emphasis'}>{staticPending.toFixed(2)}m</strong>
                              </div>
                            );
                          })()}
                        </td>

                        {/* Pieces (PDF Section 3.2: entering pieces auto-computes metres) */}
                        <td>
                          {(() => {
                            let maxPcsForRow = null;
                            let pendingPcsForRow = null;
                            if (item.order_item_id) {
                              for (let oIdx = 0; oIdx < availableSalesOrders.length; oIdx++) {
                                const ord = availableSalesOrders[oIdx];
                                const activeList = isStyleCombined(oIdx) ? (ord.items || []) : (ord.separateItems || []);
                                const fallbackList = isStyleCombined(oIdx) ? (ord.separateItems || []) : (ord.items || []);
                                const matchIt = activeList.find(it => it.id === item.order_item_id) ||
                                  fallbackList.find(it => it.id === item.order_item_id);
                                if (matchIt && parseInt(matchIt.pcs, 10) > 0) {
                                  const totalReqPcs = parseInt(matchIt.pcs, 10) || 0;
                                  let baseOrdPcs = parseInt(matchIt.orderedPcs || 0, 10) || 0;
                                  if (initialPO && Array.isArray(initialPO.items)) {
                                    const savedPcsInThisPO = initialPO.items.reduce((s, orig) => {
                                      return (orig.order_item_id === matchIt.id) ? s + (parseInt(orig.quantity_pieces, 10) || 0) : s;
                                    }, 0);
                                    baseOrdPcs = Math.max(0, baseOrdPcs - savedPcsInThisPO);
                                  }
                                  const otherRowsPcs = (items || []).reduce((s, otherIt, oRowIdx) => {
                                    if (oRowIdx === idx) return s;
                                    if (!doesPoItemCoverOrderReq(otherIt, matchIt)) return s;
                                    return s + (parseInt(otherIt.quantity_pieces, 10) || 0);
                                  }, 0);
                                  maxPcsForRow = Math.max(0, totalReqPcs - baseOrdPcs - otherRowsPcs);
                                  pendingPcsForRow = maxPcsForRow;
                                  break;
                                }
                              }
                            }
                            return (
                              <>
                                <input
                                  type="number"
                                  min="0"
                                  max={maxPcsForRow !== null ? maxPcsForRow : undefined}
                                  placeholder="0"
                                  className="form-control form-control-sm text-end fw-semibold text-dark bg-white fs-13 w-100"
                                  style={{ borderColor: '#cbd5e1', height: '36px' }}
                                  value={item.quantity_pieces}
                                  disabled={!isSectionEditable('items')}
                                  onChange={(e) => updateItem(idx, { quantity_pieces: e.target.value })}
                                />
                                {pendingPcsForRow !== null && (
                                  <div
                                    className="text-muted text-end mt-1"
                                    style={{ fontSize: '10.5px', lineHeight: 1.2, whiteSpace: 'nowrap' }}
                                  >
                                    Pending: <strong className={pendingPcsForRow === 0 ? 'text-success' : 'text-warning-emphasis'}>{pendingPcsForRow} pcs</strong>
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </td>

                        {/* Fabric Rate */}
                        <td>
                          <input
                            type="number"
                            step="any"
                            placeholder="0.00"
                            className="form-control form-control-sm text-end bg-white fs-13 w-100"
                            style={{ borderColor: '#cbd5e1', height: '36px' }}
                            value={item.fabric_rate}
                            disabled={!isSectionEditable('items')}
                            onChange={(e) => updateItem(idx, { fabric_rate: e.target.value })}
                          />
                        </td>

                        {/* Dyeing Rate */}
                        <td>
                          <input
                            type="number"
                            step="any"
                            placeholder="0.00"
                            className="form-control form-control-sm text-end bg-white fs-13 w-100"
                            style={{ borderColor: '#cbd5e1', height: '36px' }}
                            value={item.dyeing_rate}
                            disabled={!isSectionEditable('items')}
                            onChange={(e) => updateItem(idx, { dyeing_rate: e.target.value })}
                          />
                        </td>

                        {/* Total Actual Cost per Metre (PDF: Fabric Rate + Dyeing Rate) in clean box */}
                        <td>
                          <div
                            className="form-control form-control-sm text-end fw-semibold text-dark bg-light d-flex align-items-center justify-content-end fs-13 w-100"
                            style={{ borderColor: '#cbd5e1', height: '36px' }}
                            title="Total Actual Cost per Metre (Fabric Rate + Dyeing Rate)"
                          >
                            ₹{Number(item.total_actual_cost || 0).toFixed(2)}
                          </div>
                        </td>

                        {/* Total Line Amount in clean box */}
                        <td>
                          <div
                            className="form-control form-control-sm text-end fw-bold text-success bg-success-subtle d-flex align-items-center justify-content-end fs-13 w-100"
                            style={{ borderColor: '#a7f3d0', height: '36px' }}
                            title="Total Line Item Amount (Metres × Total Cost/m)"
                          >
                            ₹{Number(item.total_amount || 0).toFixed(2)}
                          </div>
                        </td>

                        {/* Swatch Photo: Camera Capture or File Chooser (PDF Section 3.2) */}
                        <td className="text-center">
                          <div className="d-flex align-items-center justify-content-center gap-1">
                            <label
                              className={`btn btn-sm btn-light border p-1 rounded-2 mb-0 ${isLocked ? 'disabled' : ''}`}
                              style={{ cursor: isLocked ? 'not-allowed' : 'pointer' }}
                              title="Capture Swatch via Camera"
                            >
                              <i className={`ti ${item.sample_photo ? 'ti-photo-check text-success' : 'ti-camera text-muted'} fs-14`}></i>
                              {!isLocked && (
                                <input
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  className="d-none"
                                  onChange={(e) => {
                                    const file = e.target.files[0];
                                    if (file) {
                                      const reader = new FileReader();
                                      reader.onload = (re) => updateItem(idx, { sample_photo: re.target.result });
                                      reader.readAsDataURL(file);
                                    }
                                  }}
                                />
                              )}
                            </label>
                            {!isLocked && (
                              <label
                                className="btn btn-sm btn-light border p-1 rounded-2 mb-0"
                                style={{ cursor: 'pointer' }}
                                title="Choose Swatch Image File"
                              >
                                <i className="ti ti-upload text-muted fs-14"></i>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="d-none"
                                  onChange={(e) => {
                                    const file = e.target.files[0];
                                    if (file) {
                                      const reader = new FileReader();
                                      reader.onload = (re) => updateItem(idx, { sample_photo: re.target.result });
                                      reader.readAsDataURL(file);
                                    }
                                  }}
                                />
                              </label>
                            )}
                            {item.sample_photo && !isLocked && (
                              <button
                                type="button"
                                className="btn btn-link btn-sm text-danger p-0 text-decoration-none"
                                title="Remove swatch photo"
                                onClick={() => updateItem(idx, { sample_photo: null })}
                              >
                                <i className="ti ti-x fs-12"></i>
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Action: Delete Row */}
                        {!isLocked && isSectionEditable('items') && (
                          <td className="text-center">
                            <button
                              type="button"
                              className="btn btn-link btn-sm text-danger p-0 text-decoration-none"
                              title="Delete row"
                              onClick={() => removeItemRow(idx)}
                            >
                              <i className="ti ti-trash fs-14"></i>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
              {items.length > 0 && (
                <tfoot style={{ background: '#f8fafc', fontWeight: 'bold' }}>
                  <tr>
                    <td colSpan={6} className="text-end text-secondary fs-12 py-2">
                      GRAND TOTALS:
                    </td>
                    <td className="text-end text-dark fs-13 py-2">
                      {grandTotalMeters.toFixed(2)} m
                    </td>
                    <td className="text-end text-dark fs-13 py-2">
                      {grandTotalPieces} pcs
                    </td>
                    <td colSpan={2} className="text-end text-secondary fs-12 py-2">
                      Total Actual Job Cost:
                    </td>
                    <td colSpan={2} className="text-end py-2">
                      <div
                        className="form-control form-control-sm text-end fw-bold text-success bg-success-subtle d-inline-flex align-items-center justify-content-end fs-13 px-3"
                        style={{ borderColor: '#a7f3d0', height: '36px', minWidth: '110px' }}
                        title="Grand Total Actual Job Cost"
                      >
                        ₹{grandTotalCost.toFixed(2)}
                      </div>
                    </td>
                    <td colSpan={!isLocked && isSectionEditable('items') ? 2 : 1}></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Running PO Summary Table below items */}
        {items.length > 0 && (
          <div className="p-3 border-top bg-light" style={{ borderColor: '#e2e8f0' }}>
            <span className="fs-11 fw-bold text-secondary text-uppercase d-block mb-1.5">
              <i className="ti ti-table me-1"></i> Running PO Summary:
            </span>
            <div className="d-flex flex-wrap gap-2">
              {items.map((it, i) => (
                <div key={i} className="badge bg-white text-dark border p-2 d-flex align-items-center gap-2 shadow-2xs" style={{ borderColor: '#cbd5e1' }}>
                  <span style={{ width: '10px', height: '10px', borderRadius: '2px', background: it.color_hex || '#cbd5e1', border: '1px solid #999' }} />
                  <span><strong>{it.color_name || 'Item'}</strong>:</span>
                  <span>{it.fabric_name ? `${it.fabric_name}${it.width ? ` (${it.width}")` : ''}` : '(No Fabric)'}</span>
                  {it.article_name && <span className="text-primary">• {it.article_name}</span>}
                  {(it.style_name || selectedStyles[0]) && (
                    <span className="text-muted">({it.style_name || selectedStyles[0]})</span>
                  )}
                  <span className="text-dark fw-bold">[{it.quantity_meters || 0}m / {it.quantity_pieces || 0}pcs]</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* SECTION: TERMS, SPECIAL INSTRUCTIONS & REMARKS                            */}
      {/* ========================================================================= */}
      <div className="card border mb-4 shadow-sm" style={{ borderRadius: '10px', borderColor: '#e2e8f0', background: '#ffffff' }}>
        <div className="p-3 px-4 border-bottom d-flex align-items-center justify-content-between" style={{ background: '#fafbfc' }}>
          <div className="d-flex align-items-center gap-2.5">
            <i className="ti ti-notes text-secondary fs-16"></i>
            <h6 className="mb-0 fw-bold text-dark fs-14">Terms, Special Instructions &amp; Remarks</h6>
          </div>
        </div>
        <div className="p-4">
          <textarea
            className="form-control form-control-sm bg-white fs-13"
            rows={3}
            placeholder="Enter terms, tolerance limits, dyeing instructions, or remarks..."
            style={{ borderColor: '#cbd5e1', borderRadius: '6px' }}
            value={terms}
            disabled={isLocked || (!isSectionEditable('terms') && !isSectionEditable('all'))}
            onChange={(e) => setTerms(e.target.value)}
          />
        </div>
      </div>

      {/* ========================================================================= */}
      {/* BOTTOM ACTION BAR                                                         */}
      {/* ========================================================================= */}
      <div className="d-flex align-items-center justify-content-between pb-5">
        <button
          type="button"
          className="btn btn-light border px-4 py-2 text-secondary fs-13 fw-semibold rounded-2"
          onClick={handleExit}
          style={{ borderColor: '#cbd5e1' }}
        >
          {isLocked ? 'Close' : 'Cancel'}
        </button>

        <div className="d-flex align-items-center gap-2">
          {!isLocked && (
            <>
              <button
                type="button"
                className="btn btn-light border px-3.5 py-2 fs-13 fw-semibold rounded-2 shadow-xs d-flex align-items-center gap-1.5"
                style={{ borderColor: '#cbd5e1' }}
                onClick={() => handleSubmit('draft')}
                title="Save as Draft (keep in draft state, not ready for Challan)"
              >
                <i className="ti ti-file-text fs-15 text-muted"></i>
                <span>Save as Draft</span>
              </button>

              <button
                type="button"
                className="btn btn-primary px-4 py-2 fs-13 fw-semibold rounded-2 shadow-xs d-flex align-items-center gap-1.5"
                onClick={() => handleSubmit('challan')}
                title="Save PO and immediately create Dispatch Challan"
              >
                <i className="ti ti-truck-delivery fs-15"></i>
                <span>Save &amp; Create Dispatch Challan</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* INLINE MASTER MODALS                                                      */}
      {/* ========================================================================= */}
      {showInlineVendorModal && (
        <VendorMasterView
          isInline={true}
          vendors={vendorList}
          defaultTypes={processType && processType !== 'All Processes' ? [processType] : ['Dyeing']}
          onCloseInline={(saved) => {
            if (saved && (saved.name || saved.vendorName)) {
              handleVendorSaved(saved);
            } else {
              setShowInlineVendorModal(false);
            }
          }}
          onSaveVendor={(newVendor) => {
            handleVendorSaved(newVendor);
          }}
        />
      )}

      {showInlineFabricModal && (
        <FabricMasterView
          isInline={true}
          onCloseInline={() => setShowInlineFabricModal(false)}
          onSaveFabric={(newFabric) => {
            const formatted = {
              id: newFabric.id,
              name: newFabric.qualityName || newFabric.name,
              widths: newFabric.widths || ['44', '48', '58'],
              shrinkage: parseFloat(newFabric.defaultShrinkage) || 4.0,
              defaultRate: ''
            };
            setFabricList([formatted, ...fabricList]);
            setShowInlineFabricModal(false);
          }}
        />
      )}

      {showInlineColorModal && (
        <AddColorModal
          isOpen={showInlineColorModal}
          onClose={() => setShowInlineColorModal(false)}
          onAddColor={(newColor) => {
            const formatted = {
              id: newColor.id,
              name: newColor.name,
              hex: newColor.hex || '#333333'
            };
            setColorList([formatted, ...colorList]);
            if (activeColorRowIndex !== null && items[activeColorRowIndex]) {
              updateItem(activeColorRowIndex, {
                color_id: formatted.id,
                color_name: formatted.name,
                color_hex: formatted.hex
              });
            }
            setShowInlineColorModal(false);
          }}
        />
      )}
    </div>
  );
}

