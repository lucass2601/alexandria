import { useEffect, useRef, useState } from 'react';

interface Props {
  /** The title of the book, to name the menu for screen readers. */
  title: string;
  disabled: boolean;
  onRemove: () => void;
}

/**
 * The "…" menu at a book in the library view. Opens below its button; closes on Escape, on a
 * click elsewhere, and when an item is chosen.
 */
export function BookMenu({ title, disabled, onRemove }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const firstItemRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    firstItemRef.current?.focus();
    function closeOnClickElsewhere(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOnClickElsewhere);
    return () => {
      document.removeEventListener('pointerdown', closeOnClickElsewhere);
    };
  }, [open]);

  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  return (
    <div className="book-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        className="book-menu-button"
        aria-label={`Mehr zu „${title}“`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          setOpen((wasOpen) => !wasOpen);
        }}
      >
        …
      </button>
      {open && (
        <div
          className="menu"
          role="menu"
          onKeyDown={(event) => {
            if (event.key === 'Escape') close();
          }}
        >
          <button
            ref={firstItemRef}
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onRemove();
            }}
          >
            Buch entfernen
          </button>
        </div>
      )}
    </div>
  );
}
