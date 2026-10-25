import React, { useState, useRef, useEffect } from 'react';
import { formatCurrency } from '../../utils/formatters';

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
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef(null);

  // Filter items matching typed text
  const filtered = items.filter((item) => {
    if (!value || typeof value !== 'string') return true;
    const query = value.toLowerCase().trim();
    return filterKeys.some((k) =>
      String(item[k] || '')
        .toLowerCase()
        .includes(query)
    );
  });

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleKeyDown(e) {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setIsOpen(true);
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
    onSelect(item);
    setIsOpen(false);
  }

  return (
    <div className="autocomplete-container" ref={containerRef}>
      <input
        type="text"
        className="form-input"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setIsOpen(true);
          setHighlightIndex(0);
        }}
        onFocus={() => setIsOpen(true)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoComplete="off"
      />
      {isOpen && filtered.length > 0 && (
        <div className="autocomplete-dropdown">
          {filtered.slice(0, 10).map((item, index) => (
            <div
              key={item.product_id || item.id || index}
              className={`autocomplete-item ${index === highlightIndex ? 'highlighted' : ''}`}
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelectItem(item);
              }}
              onClick={() => handleSelectItem(item)}
              onMouseEnter={() => setHighlightIndex(index)}
            >
              {renderItem ? (
                renderItem(item)
              ) : (
                <>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{item[displayKey]}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {item[secondaryKey]}
                    </div>
                  </div>
                  {item.price !== undefined && (
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 700, color: 'var(--color-primary)' }}>
                        {formatCurrency(item.price)}
                      </div>
                      {item.stock_qty !== undefined && (
                        <div
                          style={{
                            fontSize: '0.7rem',
                            color: item.is_low_stock ? 'var(--color-danger)' : 'var(--color-success)',
                            fontWeight: 600,
                          }}
                        >
                          Stock: {item.stock_qty} {item.unit || ''}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
