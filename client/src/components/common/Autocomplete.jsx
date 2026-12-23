import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { formatCurrency } from '../../utils/formatters';

const MAX_VISIBLE_ITEMS = 50;

/**
 * Autocomplete — floating popup rendered via React Portal so it always
 * escapes table cells, modals, and overflow:hidden containers.
 *
 * Optimized for large catalogs (1,000+ items & rows):
 * - Filters lazily only when the popup is open.
 * - Ranks exact ID/name matches first, then prefix matches, then substring matches.
 * - Keeps keyboard highlightIndex strictly within the rendered slice.
 */
export default function Autocomplete({
  items = [],
  value = '',
  onChange,
  onSelect,
  onBlur,
  placeholder = 'Type to search...',
  displayKey = 'name',
  secondaryKey = 'product_id',
  filterKeys = ['name', 'product_id'],
  renderItem,
  isOptionDisabled,
  disabledLabel = 'Out of Stock',
  exactMatchKey,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [popupStyle, setPopupStyle] = useState({});
  const inputRef = useRef(null);
  const popupRef = useRef(null);

  // Compute relevance-ranked top matches only when open
  const visibleItems = useMemo(() => {
    if (!isOpen) return [];
    const query = typeof value === 'string' ? value.toLowerCase().trim() : '';
    if (!query) return items.slice(0, MAX_VISIBLE_ITEMS);

    const exact = [];
    const idPrefix = [];
    const namePrefix = [];
    const substring = [];
    const checkSecondary = secondaryKey && filterKeys.includes(secondaryKey);
    const checkDisplay = displayKey && filterKeys.includes(displayKey);

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const secVal = checkSecondary ? String(item[secondaryKey] || '').trim().toLowerCase() : '';
      const dispVal = checkDisplay ? String(item[displayKey] || '').trim().toLowerCase() : '';

      if ((checkSecondary && secVal === query) || (checkDisplay && dispVal === query)) {
        exact.push(item);
      } else if (checkSecondary && secVal && secVal.startsWith(query)) {
        if (idPrefix.length < MAX_VISIBLE_ITEMS) idPrefix.push(item);
      } else if (checkDisplay && dispVal && dispVal.startsWith(query)) {
        if (namePrefix.length < MAX_VISIBLE_ITEMS) namePrefix.push(item);
      } else if (
        exact.length + idPrefix.length + namePrefix.length + substring.length < MAX_VISIBLE_ITEMS &&
        filterKeys.some((k) => String(item[k] || '').toLowerCase().includes(query))
      ) {
        substring.push(item);
      }
    }

    return [...exact, ...idPrefix, ...namePrefix, ...substring].slice(0, MAX_VISIBLE_ITEMS);
  }, [isOpen, items, value, displayKey, secondaryKey, filterKeys]);

  // Reposition popup relative to the input element
  const reposition = useCallback(() => {
    if (!inputRef.current) return;
    const rect = inputRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const popupH = Math.min(visibleItems.length * 56, 420);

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
  }, [visibleItems.length]);

  function openPopup() {
    reposition();
    setIsOpen(true);
    setHighlightIndex(0);
    setHasNavigated(false);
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
    const len = visibleItems.length;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (len > 0) {
        setHighlightIndex((prev) => (prev + 1) % len);
        setHasNavigated(true);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (len > 0) {
        setHighlightIndex((prev) => (prev - 1 + len) % len);
        setHasNavigated(true);
      }
    } else if (e.key === 'Enter') {
      const target = visibleItems[highlightIndex] || visibleItems[0];
      if (isOpen && target) {
        if (exactMatchKey && !hasNavigated) {
          const query = String(value || '').trim().toLowerCase();
          const targetKey = String(target[exactMatchKey] || '').trim().toLowerCase();
          if (!query || targetKey !== query) {
            e.preventDefault();
            return;
          }
        }
        e.preventDefault();
        handleSelectItem(target);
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

  const popup = isOpen && visibleItems.length > 0 && createPortal(
    <div
      ref={popupRef}
      className="autocomplete-popup"
      style={popupStyle}
    >
      {visibleItems.map((item, index) => {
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
        onBlur={() => {
          if (onBlur) onBlur();
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoComplete="off"
      />
      {popup}
    </div>
  );
}
