/**
 * Global English <-> Hindi Translator for Rain Drop ERP
 * Translates Sidebar, Header, All Modules, All Masters, Modals, and Buttons
 * while preserving original English text in a WeakMap for instant lossless switching.
 */

export const LANGUAGE_STORAGE_KEY = 'erp_language_v1';

const EXACT_HI_DICT = {
  // Brand & Header
  'Rain Drop ERP': 'रेन ड्रॉप ईआरपी',
  'Garment Manufacturing': 'गारमेंट मैन्युफैक्चरिंग',
  'MAIN NAVIGATION': 'मुख्य नेविगेशन',
  'Main Navigation': 'मुख्य नेविगेशन',
  'Profile Settings': 'प्रोफ़ाइल सेटिंग्स',
  'Notifications': 'सूचनाएं',
  'Logout': 'लॉग आउट',
  'Sign Out': 'लॉग आउट',

  // Sidebar Modules & Submenus
  'Dashboard': 'डैशबोर्ड',
  'Merchandiser Hub': 'मर्चेंडाइजर हब',
  'Orders': 'ऑर्डर्स',
  'Sales Orders': 'सेल्स ऑर्डर्स',
  'Procurement': 'खरीद (प्रोक्योरमेंट)',
  'Purchase Orders': 'परचेज ऑर्डर (PO)',
  'Goods Receipt (GRN)': 'माल प्राप्ति (GRN)',
  'Quality Check (QC)': 'गुणवत्ता जांच (QC)',
  'Stock Pool': 'स्टॉक पूल',
  'Rejected Stock Pool': 'रिजेक्टेड स्टॉक पूल',
  'Processing (Dye/Print)': 'प्रोसेसिंग (डाई/प्रिंट)',
  'Challans': 'चालान',
  'Record Inward (GRN)': 'इनवर्ड दर्ज करें (GRN)',
  'QC & Lot Division': 'QC और लॉट विभाजन',
  'Cutting & Consumption': 'कटिंग और खपत',
  'Cutting PO (P1)': 'कटिंग PO (P1)',
  'Checklist Gate': 'चेकलिस्ट गेट',
  'Cutting Sheet': 'कटिंग शीट',
  'Consumption & Stock': 'खपत और स्टॉक',
  'Stitching (Module 5)': 'सिलाई (मॉड्यूल 5)',
  'Cutting Challans': 'कटिंग चालान',
  'Stitching Supervisor': 'सिलाई सुपरवाइजर',
  'Finishing Supervisor': 'फिनिशिंग सुपरवाइजर',
  'All Challans': 'सभी चालान',
  'Masters': 'मास्टर्स',
  'Customer': 'ग्राहक (कस्टमर)',
  'Customers': 'ग्राहक',
  'Article': 'आर्टिकल',
  'Articles': 'आर्टिकल्स',
  'Color': 'रंग (कलर)',
  'Colors': 'रंग',
  'Size Series': 'साइज सीरीज',
  'Accessories': 'एक्सेसरीज',
  'Fabrics': 'कपड़े (फैब्रिक्स)',
  'Fabric': 'कपड़ा',
  'Vendors': 'विक्रेता (वेंडर्स)',
  'Vendor': 'विक्रेता',
  'Transporters': 'ट्रांसपोर्टर्स',
  'Transporter': 'ट्रांसपोर्टर',
  'Thread Master': 'धागा मास्टर',
  'Layer Man': 'लेयर मैन',
  'Worker': 'कारीगर (वर्कर)',
  'Workers': 'कारीगर',
  'Activity Log': 'गतिविधि लॉग',

  // Merchandiser Hub
  'Merchandiser Workflow & Daily To-Do Hub': 'मर्चेंडाइजर वर्कफ़्लो और दैनिक टू-डू हब',
  'Order allocation, sample checklist, sequential/parallel process flow & automated PO/GRN/QC reminders':
    'ऑर्डर आवंटन, सैंपल चेकलिस्ट, क्रमिक/समानांतर प्रक्रिया और स्वचालित PO/GRN/QC रिमाइंडर',
  'Logged in as:': 'लॉगिन उपयोगकर्ता:',
  'Manage Team': 'टीम प्रबंधन',
  'Create & Allocate Order': 'नया ऑर्डर बनाएं और आवंटित करें',
  'Daily To-Do List': 'दैनिक टू-डू सूची',
  'Orders & Allocation': 'ऑर्डर्स और आवंटन',
  'Production Flow Builder': 'प्रोडक्शन फ्लो बिल्डर',
  'All caught up!': 'सब काम पूरा हो गया है!',
  'Open Order Form': 'ऑर्डर फॉर्म खोलें',
  'Order Form': 'ऑर्डर फॉर्म',
  'Flow Builder': 'फ्लो बिल्डर',
  'Change Merchandiser': 'मर्चेंडाइजर बदलें',
  'Mark PO Created': 'PO बन गया मार्क करें',
  'Go to Process PO Module': 'प्रोसेस PO मॉड्यूल में जाएं',
  'Save Dispatch Date': 'डिस्पैच दिनांक सेव करें',
  'Save Expected Date': 'अपेक्षित दिनांक सेव करें',
  'Received in Full (GRN Created)': 'पूरा माल प्राप्त (GRN बना)',
  'Mark QC OK (Trigger Next Process)': 'QC OK मार्क करें (अगली प्रक्रिया शुरू करें)',
  'Select Style / Order:': 'स्टाइल / ऑर्डर चुनें:',
  'Save Flow': 'फ्लो सेव करें',
  'Start Order': 'ऑर्डर शुरू करें',
  'Add to Sequence': 'क्रम में जोड़ें',
  'Step': 'चरण',
  'Process': 'प्रक्रिया',
  'Process Name': 'प्रक्रिया का नाम',
  'Stage / Status': 'चरण / स्थिति',
  'Remove': 'हटाएं',
  'Not Started': 'शुरू नहीं हुआ',
  'Pending': 'लंबित',
  'Completed': 'पूर्ण',
  'Allocated': 'आवंटित',

  // Common Actions & Table Headers
  'Order ID': 'ऑर्डर आईडी',
  'Style Name': 'स्टाइल का नाम',
  'Style / Design Name *': 'स्टाइल / डिज़ाइन का नाम *',
  'Order Date': 'ऑर्डर दिनांक',
  'Expected Delivery': 'अपेक्षित डिलीवरी',
  'Priority': 'प्राथमिकता',
  'Status': 'स्थिति',
  'Actions': 'कार्रवाई',
  'Action': 'कार्रवाई',
  'Save': 'सेव करें',
  'Save & Allocate': 'सेव करें और आवंटित करें',
  'Save as Draft': 'ड्राफ्ट सेव करें',
  'Cancel': 'रद्द करें',
  'Close': 'बंद करें',
  'Edit': 'संपादित करें',
  'Edit Order': 'ऑर्डर संपादित करें',
  'Delete': 'हटाएं',
  'Add': 'जोड़ें',
  'Create': 'बनाएं',
  'New Order': 'नया ऑर्डर',
  'New Sales Order': 'नया सेल्स ऑर्डर',
  'Search': 'खोजें',
  'Filter': 'फ़िल्टर',
  'Reset': 'रीसेट',
  'Clear': 'साफ़ करें',
  'Export': 'निर्यात (एक्सपोर्ट)',
  'Print': 'प्रिंट',
  'Download': 'डाउनलोड',
  'Submit': 'सबमिट करें',
  'Confirm': 'पुष्टि करें',
  'Approve': 'स्वीकृत करें',
  'Reject': 'अस्वीकार करें',
  'Yes': 'हाँ',
  'No': 'नहीं',
  'Not applicable': 'लागू नहीं',
  'Remarks': 'टिप्पणी',
  'Remark': 'टिप्पणी',
  'Description': 'विवरण',
  'Name': 'नाम',
  'Phone': 'फ़ोन',
  'Email': 'ईमेल',
  'Address': 'पता',
  'City': 'शहर',
  'State': 'राज्य',
  'Country': 'देश',
  'Date': 'दिनांक',
  'Quantity': 'मात्रा',
  'Rate': 'दर',
  'Amount': 'राशि',
  'Total': 'कुल',
  'Width': 'चौड़ाई',
  'Meters': 'मीटर',
  'Pieces': 'पीस',
  'Active': 'सक्रिय',
  'Inactive': 'निष्क्रिय',
  'Draft': 'ड्राफ्ट',
  'In Production': 'प्रोडक्शन में',
  'Sample Collection Checklist (Merchandiser)': 'सैंपल कलेक्शन चेकलिस्ट (मर्चेंडाइजर)',
  'Allocated Merchandiser': 'आवंटित मर्चेंडाइजर',
  'Sample Checklist': 'सैंपल चेकलिस्ट',
  'Process Flow': 'प्रक्रिया फ्लो',
  'Mark all read': 'सभी को पढ़ा हुआ मार्क करें',
  'Dismiss': 'बंद करें',
  '3 Days': '3 दिन',
  '7 Days': '7 दिन',
  'Remind me after:': 'मुझे याद दिलाएं:'
};

// Word/phrase fallback replacements for compound or dynamic strings
const PHRASE_REPLACEMENTS = [
  ['Search across customers, colors, articles, sizes, accessories...', 'ग्राहक, रंग, आर्टिकल, साइज, एक्सेसरीज खोजें...'],
  ['Search across customers, colors, articles, sizes, accessc', 'ग्राहक, रंग, आर्टिकल, साइज खोजें...'],
  ['Create & Allocate Order', 'ऑर्डर बनाएं और आवंटित करें'],
  ['Daily To-Do List', 'दैनिक टू-डू सूची'],
  ['Orders & Allocation', 'ऑर्डर्स और आवंटन'],
  ['Production Flow Builder', 'प्रोडक्शन फ्लो बिल्डर'],
  ['Manage Team', 'टीम प्रबंधन'],
  ['Purchase Orders', 'परचेज ऑर्डर'],
  ['Purchase Order', 'परचेज ऑर्डर'],
  ['Goods Receipt Notes', 'माल प्राप्ति नोट (GRN)'],
  ['Goods Receipt', 'माल प्राप्ति'],
  ['Quality Check', 'गुणवत्ता जांच'],
  ['Sales Orders', 'सेल्स ऑर्डर्स'],
  ['Sales Order', 'सेल्स ऑर्डर'],
  ['Merchandiser', 'मर्चेंडाइजर'],
  ['Customer', 'ग्राहक'],
  ['Article', 'आर्टिकल'],
  ['Color', 'रंग'],
  ['Size Series', 'साइज सीरीज'],
  ['Accessories', 'एक्सेसरीज'],
  ['Fabric', 'कपड़ा'],
  ['Vendor', 'विक्रेता'],
  ['Transporter', 'ट्रांसपोर्टर'],
  ['Thread', 'धागा'],
  ['Worker', 'कारीगर'],
  ['Cutting', 'कटिंग'],
  ['Stitching', 'सिलाई'],
  ['Dyeing', 'डाइंग'],
  ['Printing', 'प्रिंटिंग'],
  ['Embroidery', 'कढ़ाई'],
  ['Dashboard', 'डैशबोर्ड'],
  ['Orders', 'ऑर्डर्स'],
  ['Order', 'ऑर्डर'],
  ['Masters', 'मास्टर्स'],
  ['Master', 'मास्टर'],
  ['Status', 'स्थिति'],
  ['Priority', 'प्राथमिकता'],
  ['Pending', 'लंबित'],
  ['Completed', 'पूर्ण'],
  ['Total', 'कुल'],
  ['Save', 'सेव करें'],
  ['Cancel', 'रद्द करें'],
  ['Delete', 'हटाएं'],
  ['Edit', 'संपादित करें'],
  ['Add New', 'नया जोड़ें'],
  ['Search', 'खोजें']
];

const originalTextMap = new WeakMap();
const originalPlaceholderMap = new WeakMap();
let observerInstance = null;
let isApplying = false;

export const getLanguage = () => {
  try {
    return localStorage.getItem(LANGUAGE_STORAGE_KEY) || 'en';
  } catch (e) {
    return 'en';
  }
};

export const setLanguage = (lang) => {
  const next = lang === 'hi' ? 'hi' : 'en';
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
  } catch (e) {}
  applyLanguageToDom(next);
  try {
    window.dispatchEvent(new CustomEvent('erp_language_changed', { detail: next }));
  } catch (e) {}
};

function translateStringToHindi(raw) {
  if (!raw || typeof raw !== 'string') return raw;
  const trimmed = raw.trim();
  if (!trimmed) return raw;
  // Skip pure numbers, dates, codes like ORD-2026-010, emails, or already Devanagari
  if (/^[\d\s\-/:.,%₹$+#()]+$/.test(trimmed)) return raw;
  if (/[\u0900-\u097F]/.test(trimmed)) return raw;
  if (/^(ORD|PPO|PO|GRN|QC|USR|VEND|FAB|COL|ART)-/i.test(trimmed)) return raw;

  if (EXACT_HI_DICT[trimmed]) {
    return raw.replace(trimmed, EXACT_HI_DICT[trimmed]);
  }

  // Case-insensitive exact lookup
  const lower = trimmed.toLowerCase();
  for (const [k, v] of Object.entries(EXACT_HI_DICT)) {
    if (k.toLowerCase() === lower) {
      return raw.replace(trimmed, v);
    }
  }

  // Phrase-level replacement for compound UI strings
  let out = raw;
  for (const [enPhrase, hiPhrase] of PHRASE_REPLACEMENTS) {
    if (out.includes(enPhrase)) {
      out = out.split(enPhrase).join(hiPhrase);
    }
  }
  return out;
}

function shouldSkipElement(el) {
  if (!el) return true;
  const tag = el.tagName;
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'CODE' || tag === 'PRE') {
    return true;
  }
  if (el.closest && el.closest('[data-no-translate="true"]')) {
    return true;
  }
  return false;
}

export function applyLanguageToDom(lang = getLanguage()) {
  if (typeof document === 'undefined' || !document.body) return;
  if (isApplying) return;
  isApplying = true;

  try {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (shouldSkipElement(parent)) continue;
      if (!originalTextMap.has(node)) {
        originalTextMap.set(node, node.nodeValue);
      }
      const orig = originalTextMap.get(node);
      if (lang === 'hi') {
        const translated = translateStringToHindi(orig);
        if (node.nodeValue !== translated) node.nodeValue = translated;
      } else {
        if (node.nodeValue !== orig) node.nodeValue = orig;
      }
    }

    // Translate input/textarea placeholders
    const inputs = document.querySelectorAll('input[placeholder], textarea[placeholder]');
    inputs.forEach((inp) => {
      if (shouldSkipElement(inp)) return;
      if (!originalPlaceholderMap.has(inp)) {
        originalPlaceholderMap.set(inp, inp.getAttribute('placeholder') || '');
      }
      const origPh = originalPlaceholderMap.get(inp);
      if (lang === 'hi') {
        const trPh = translateStringToHindi(origPh);
        if (inp.getAttribute('placeholder') !== trPh) inp.setAttribute('placeholder', trPh);
      } else {
        if (inp.getAttribute('placeholder') !== origPh) inp.setAttribute('placeholder', origPh);
      }
    });
  } finally {
    isApplying = false;
  }
}

export function initGlobalTranslator() {
  if (typeof document === 'undefined' || !document.body) return;
  if (observerInstance) return;

  let rafId = null;
  const scheduleApply = () => {
    if (getLanguage() !== 'hi') return;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => applyLanguageToDom('hi'));
  };

  observerInstance = new MutationObserver(() => {
    if (!isApplying && getLanguage() === 'hi') {
      scheduleApply();
    }
  });

  observerInstance.observe(document.body, {
    childList: true,
    subtree: true
  });

  if (getLanguage() === 'hi') {
    applyLanguageToDom('hi');
  }
}
