import { type ReactNode, useEffect, useRef } from "react";

/** Native window: Escape closes it, and the focus stays inside. */
export function Modal({
  label,
  className,
  onClose,
  children,
}: {
  label: string;
  className: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => box.current?.showModal(), []);
  return (
    <dialog
      ref={box}
      className={className}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => e.target === box.current && box.current.close()}
    >
      {children}
    </dialog>
  );
}
