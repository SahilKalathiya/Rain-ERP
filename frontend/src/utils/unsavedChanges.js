// Global unsaved-changes state & navigation guard

const dirtySources = new Set();
const listeners = new Set();
let confirmHandler = null;
let saveHandler = null;

export const registerSaveHandler = (fn) => {
  saveHandler = fn;
  return () => {
    if (saveHandler === fn) {
      saveHandler = null;
    }
  };
};

export const triggerActiveSave = async () => {
  if (typeof saveHandler === 'function') {
    const res = await saveHandler();
    return res !== false;
  }
  if (typeof document !== 'undefined') {
    const mainEl = document.querySelector('main');
    if (mainEl) {
      const buttons = Array.from(mainEl.querySelectorAll('button:not([disabled])'));
      const saveBtn = buttons.find((b) => {
        const t = (b.textContent || '').trim();
        return (
          b.getAttribute('type') === 'submit' ||
          /^(save order|save &|save as draft|save|update|submit|create)\b/i.test(t)
        );
      });
      if (saveBtn) {
        saveBtn.setAttribute('data-bypass-unsaved', 'true');
        saveBtn.click();
        saveBtn.removeAttribute('data-bypass-unsaved');
        return true;
      }
    }
  }
  return true;
};

const notify = () => {
  const dirty = dirtySources.size > 0;
  listeners.forEach((fn) => {
    try {
      fn(dirty);
    } catch (e) {}
  });
};

export const markDirty = (source = 'global') => {
  if (!dirtySources.has(source)) {
    dirtySources.add(source);
    notify();
  }
};

export const clearDirty = (source = 'global') => {
  if (dirtySources.delete(source)) {
    notify();
  }
};

export const clearAllDirty = () => {
  if (dirtySources.size > 0) {
    dirtySources.clear();
    notify();
  }
};

export const hasUnsavedChanges = () => dirtySources.size > 0;

export const subscribeUnsavedChanges = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const registerConfirmHandler = (fn) => {
  confirmHandler = fn;
  return () => {
    if (confirmHandler === fn) {
      confirmHandler = null;
    }
  };
};

export const requestNavigation = (onProceed) => {
  if (!hasUnsavedChanges()) {
    if (onProceed) onProceed();
    return true;
  }
  if (confirmHandler) {
    confirmHandler(onProceed);
    return false;
  }
  if (onProceed) onProceed();
  return true;
};

export const isTrackableFormControl = (el) => {
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toUpperCase();
  if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') return false;
  if (el.disabled || el.readOnly) return false;
  const type = (el.getAttribute('type') || '').toLowerCase();
  if (type === 'search' || type === 'hidden') return false;
  if (el.closest('[data-ignore-unsaved="true"]')) return false;
  const placeholder = (el.getAttribute('placeholder') || '').toLowerCase();
  const ariaLabel = (el.getAttribute('aria-label') || '').toLowerCase();
  if (placeholder.includes('search') || placeholder.includes('filter') || ariaLabel.includes('search')) {
    return false;
  }
  return true;
};
