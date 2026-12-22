import React, { useState, useMemo, useRef, useEffect } from 'react';

const TEXTILE_DICTIONARY = [
  // Colors
  'Red', 'Blue', 'Green', 'Yellow', 'Black', 'White', 'Pink', 'Purple', 'Orange', 'Brown',
  'Grey', 'Gray', 'Beige', 'Cream', 'Ivory', 'Maroon', 'Navy', 'Teal', 'Olive', 'Mustard',
  'Rust', 'Wine', 'Lavender', 'Coral', 'Gold', 'Silver', 'Charcoal', 'Magenta', 'Cyan',
  'Turquoise', 'Peach', 'Mint', 'Sage', 'Sky', 'Royal', 'Rama', 'Jamun', 'Mehendi', 'Pista',
  'Offwhite', 'Self', 'Matching', 'Multi', 'Natural', 'Dyed', 'Greige',
  // Articles & Garments
  'Kurta', 'Kurti', 'Pant', 'Palazzo', 'Plazo', 'Dupatta', 'Salwar', 'Pajama', 'Trouser',
  'Shirt', 'Top', 'Tunic', 'Dress', 'Gown', 'Lehenga', 'Blouse', 'Saree', 'Shawl', 'Stole',
  'Jacket', 'Koti', 'Sharara', 'Gharara', 'Churidar', 'Kaftan', 'Skirt', 'Bottom', 'Upper',
  // Fabric Roles & Placements
  'Main', 'Body', 'Lining', 'Aster', 'Astar', 'Yoke', 'Sleeve', 'Sleeves', 'Collar', 'Cuff',
  'Placket', 'Pocket', 'Pockets', 'Front', 'Back', 'Neck', 'Neckline', 'Hem', 'Bottom',
  'Border', 'Panel', 'Side', 'Slit', 'Waistband', 'Belt', 'Dori', 'Tassel', 'Tassels',
  'Shoulder', 'Armhole', 'Chest', 'Patti', 'Piping', 'Frill', 'Gathers', 'Pleats', 'Full',
  // Fabrics & Qualities
  'Cotton', 'Voile', 'Rayon', 'Silk', 'Linen', 'Muslin', 'Georgette', 'Chiffon', 'Organza',
  'Velvet', 'Denim', 'Cambric', 'Poplin', 'Malmal', 'Mulmul', 'Chanderi', 'Brocade',
  'Jacquard', 'Satin', 'Crepe', 'Polyester', 'Viscose', 'Modal', 'Slub', 'Flex', 'Twill',
  'Net', 'Tulle', 'Taffeta', 'Khadi', 'Jute', 'Wool', 'Cashmere', 'Kota', 'Doria',
  // Accessories & Processes
  'Button', 'Buttons', 'Lace', 'Zipper', 'Hook', 'Eye', 'Elastic', 'Thread', 'Interlining',
  'Fusing', 'Buckram', 'Mirror', 'Sequins', 'Beads', 'Pearl', 'Pearls', 'Gota', 'Zari',
  'Dyeing', 'Printing', 'Embroidery', 'Handwork', 'Schiffli', 'Washing', 'Finishing', 'Cutting',
  'Stitching', 'Packing', 'Kaj', 'Kaaj', 'Overlock', 'Interlock'
];

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export default function SpellCheckInput({
  value = '',
  onChange,
  extraWords = [],
  className = 'form-control form-control-sm',
  style = {},
  disabled = false,
  placeholder = '',
  title = '',
  ...rest
}) {
  const [focused, setFocused] = useState(false);
  const [touched, setTouched] = useState(false);
  const wrapRef = useRef(null);

  const dictionary = useMemo(() => {
    const map = new Map();
    [...TEXTILE_DICTIONARY, ...(extraWords || [])].forEach((w) => {
      const clean = String(w || '').trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), clean);
      }
    });
    return map;
  }, [extraWords]);

  const analysis = useMemo(() => {
    const text = String(value || '');
    const tokens = text.split(/\s+/).filter(Boolean);
    const misspelled = [];

    for (const rawTok of tokens) {
      const cleanTok = rawTok.replace(/[^a-zA-Z]/g, '');
      if (cleanTok.length < 2) continue;
      const lower = cleanTok.toLowerCase();
      if (dictionary.has(lower)) continue;

      // Find close suggestions
      const scored = [];
      for (const [dictLower, dictOrig] of dictionary.entries()) {
        if (dictLower.startsWith(lower)) {
          scored.push({ word: dictOrig, score: 0.5 });
          continue;
        }
        const dist = levenshtein(lower, dictLower);
        const maxAllowed = lower.length <= 4 ? 2 : 3;
        if (dist <= maxAllowed) {
          scored.push({ word: dictOrig, score: dist });
        }
      }
      scored.sort((a, b) => a.score - b.score || a.word.localeCompare(b.word));
      misspelled.push({
        token: rawTok,
        clean: cleanTok,
        suggestions: scored.slice(0, 4).map((s) => s.word)
      });
    }

    return {
      hasTypo: misspelled.length > 0,
      firstTypo: misspelled[0] || null
    };
  }, [value, dictionary]);

  useEffect(() => {
    const handleDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, []);

  const showRedMark = !disabled && touched && analysis.hasTypo;
  const suggestions = analysis.firstTypo?.suggestions || [];
  const showDropdown = !disabled && focused && analysis.hasTypo && suggestions.length > 0;

  const applySuggestion = (suggestedWord) => {
    if (!onChange || !analysis.firstTypo) return;
    const target = analysis.firstTypo.token;
    const nextVal = String(value || '').replace(target, suggestedWord);
    onChange({ target: { value: nextVal } });
    setFocused(false);
  };

  return (
    <div ref={wrapRef} className="position-relative w-100">
      <input
        type="text"
        spellCheck={true}
        className={className}
        style={{
          ...style,
          ...(showRedMark
            ? {
                borderColor: '#dc2626',
                backgroundColor: '#fef2f2',
                textDecoration: 'underline wavy #dc2626',
                paddingRight: '22px'
              }
            : {})
        }}
        value={value}
        onChange={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setTouched(true);
          setTimeout(() => setFocused(false), 160);
        }}
        disabled={disabled}
        placeholder={placeholder}
        title={
          showRedMark && suggestions.length > 0
            ? `Possible typo ("${analysis.firstTypo.clean}"). Did you mean: ${suggestions.join(', ')}?`
            : title
        }
        {...rest}
      />
      {showRedMark && (
        <span
          className="position-absolute top-50 translate-middle-y d-inline-flex align-items-center justify-content-center"
          style={{ right: '6px', color: '#dc2626', pointerEvents: 'none' }}
        >
          <i className="ti ti-alert-circle fs-13"></i>
        </span>
      )}
      {showDropdown && (
        <div
          className="position-absolute start-0 mt-1 bg-white border rounded-3 shadow-lg p-1.5"
          style={{ zIndex: 1080, minWidth: '170px', borderColor: '#cbd5e1' }}
        >
          <div className="fs-10 fw-bold text-muted px-1.5 mb-1">Suggestions</div>
          <div className="d-flex flex-column gap-1">
            {suggestions.map((sug) => (
              <button
                key={sug}
                type="button"
                className="btn btn-sm btn-light border-0 text-start fs-11 fw-semibold px-2 py-1 rounded-2 d-flex align-items-center justify-content-between"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applySuggestion(sug);
                }}
              >
                <span className="text-dark">{sug}</span>
                <span className="badge bg-primary-subtle text-primary fs-9">Use</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
