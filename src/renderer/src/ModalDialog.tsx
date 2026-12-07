import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';

interface Props {
  title: ReactNode;
  /**
   * Called when the reader presses Escape. Without it, Escape does nothing: the reader has to
   * choose one of the dialog's buttons.
   */
  onCancel?: () => void;
  /** The element that has the focus when the dialog opens; otherwise its first button. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** The text of the question, then its buttons in an element with class `actions`. */
  children: ReactNode;
}

/**
 * A question to the reader that blocks the rest of the window until they answer it. Shown while
 * the parent renders it; closing is up to the parent.
 */
export function ModalDialog({ title, onCancel, initialFocus, children }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    initialFocus?.current?.focus();
    return () => {
      dialog?.close();
    };
  }, [initialFocus]);

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        // The dialog closes only when the parent stops showing it.
        event.preventDefault();
        onCancel?.();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  );
}
