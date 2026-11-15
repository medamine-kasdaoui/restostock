"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Fenetre de saisie basee sur <dialog> (focus et touche Echap geres par le navigateur). Le contenu est recree a chaque ouverture. */
export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-labelledby="staff-modal-title"
      className="m-auto max-h-[92vh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl p-0 backdrop:bg-slate-900/50"
    >
      {open && (
        <div className="space-y-4 p-5">
          <h2 id="staff-modal-title" className="text-lg font-semibold text-slate-900">{title}</h2>
          {children}
        </div>
      )}
    </dialog>
  );
}
