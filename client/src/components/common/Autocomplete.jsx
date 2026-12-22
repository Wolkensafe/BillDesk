import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { formatCurrency } from '../../utils/formatters';

/**
 * Autocomplete — floating popup rendered via React Portal so it always
 * escapes table cells, modals, and overflow:hidden containers.
 *
 * The popup is positioned with fixed coordinates derived from the input's
 * bounding rect, so it floats above everything else on the page.
 */
export default function Autocomplete({
  items = [],
  value = '',
  onChange,
  onSelect,
  placeholder = 'Type to search...',
  displayKey = 'name',
  secondaryKey = 'product_id',
  filterKeys = ['name', 'product_id'],
  renderItem,
  isOptionDisabled,
  disabledLabel = 'Out of Stock',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [popupStyle, setPopupStyle] = useState({});
  const inputRef = useRef(null);
  const popupRef = useRef(null);

  // Filter matching items
  const filtered = items.filter((item) => {
    if (!value || typeof value !== 'string') return true;
    const query = value.toLowerCase().trim();
    return filterKeys.some((k) =>
      String(item[k] || '').toLowerCase().includes(query)
    );
  });

  // Reposition popup relative to the input element
  const reposition = useCallback(() => {
    if (!inputRef.current) return;
    const rect = inputRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const popupH = Math.min(filtered.length * 72, 280);

    // Prefer below; flip above if not enough space
    const showAbove = spaceBelow < popupH + 8 && spaceAbove > popupH + 8;

    setPopupStyle({
      position: 'fixed',
      left: rect.left,
      width: Math.max(rect.width, 300),
      zIndex: 9999,
      ...(showAbove
        ? { bottom: window.innerHeight - rect.top + 4 }
        : { top: rect.bottom + 4 }),
    });
  }, [filtered.length]);

  function openPopup() {
    reposition();
    setIsOpen(true);
    setHighlightIndex(0);
  }

  // Close on outside click
  useEffect(() => {
    function handleOutside(e) {
      if (
        inputRef.current && !inputRef.current.contains(e.target) &&
        popupRef.current && !popupRef.current.contains(e.target)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Reposition on scroll / resize
  useEffect(() => {
    if (!isOpen) return;
    const handler = () => reposition();
    window.addEventListener('scroll', handler, true);
    window.addEventListener('resize', handler);
    return () => {
      window.removeEventListener('scroll', handler, true);
      window.removeEventListener('resize', handler);
    };
  }, [isOpen, reposition]);

  function handleKeyDown(e) {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      openPopup();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex((prev) => (prev + 1) % (filtered.length || 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((prev) => (prev - 1 + filtered.length) % (filtered.length || 1));
    } else if (e.key === 'Enter') {
      if (isOpen && filtered[highlightIndex]) {
        e.preventDefault();
        handleSelectItem(filtered[highlightIndex]);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  }

  function handleSelectItem(item) {
    if (isOptionDisabled && isOptionDisabled(item)) return;
    onSelect(item);
    setIsOpen(false);
  }

  const popup = isOpen && filtered.length > 0 && createPortal(
    <div
      ref={popupRef}
      className="autocomplete-popup"
      style={popupStyle}
    >
      {filtered.slice(0, 10).map((item, index) => {
        const disabled = Boolean(isOptionDisabled && isOptionDisabled(item));
        return (
        <div
          key={item.product_id || item.customer_id || item.id || index}
          className={`autocomplete-item ${!disabled && index === highlightIndex ? 'highlighted' : ''}`}
          aria-disabled={disabled || undefined}
          title={disabled ? disabledLabel : undefined}
          style={disabled ? { opacity: 0.55, cursor: 'not-allowed', background: '#f8fafc' } : undefined}
          onMouseDown={(e) => {
            e.preventDefault();
            if (!disabled) handleSelectItem(item);
          }}
          onMouseEnter={() => {
            if (!disabled) setHighlightIndex(index);
          }}
        >
          {renderItem ? (
            renderItem(item)
          ) : (
            <>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '0.875rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {item[displayKey]}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '1px' }}>
                  {item[secondaryKey]}
                </div>
              </div>
              {item.price !== undefined && (
                <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: '12px' }}>
                  <div style={{ fontWeight: 700, color: disabled ? 'var(--text-muted)' : 'var(--color-primary)', fontSize: '0.875rem' }}>
                    {formatCurrency(item.price)}
                  </div>
                  {item.stock_qty !== undefined && (
                    <div
                      style={{
                        fontSize: '0.7rem',
                        color: disabled || item.is_low_stock ? 'var(--color-danger)' : 'var(--color-success)',
                        fontWeight: 600,
                      }}
                    >
                      {disabled ? disabledLabel : `Stock: ${item.stock_qty} ${item.unit || ''}`}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
        );
      })}
    </div>,
    document.body
  );

  return (
    <div className="autocomplete-container">
      <input
        ref={inputRef}
        type="text"
        className="form-input"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          openPopup();
        }}
        onFocus={openPopup}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoComplete="off"
      />
      {popup}
    </div>
  );
}
