"use client";

import { useId, type ReactNode } from "react";
import { X } from "@phosphor-icons/react";
import { ICON_MD } from "./icon-size";
import { useFinanceDialog } from "./finance-form-hooks";

export interface ModalDialogProps {
  title: string;
  eyebrow?: string;
  titleId?: string;
  className?: string;
  pending?: boolean;
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}

/** Shared accessible native <dialog> wrapper with focus return and pending-safe cancellation. */
export function ModalDialog({
  title,
  eyebrow,
  titleId,
  className = "finance-dialog",
  pending = false,
  onClose,
  children,
}: ModalDialogProps) {
  const autoId = useId();
  const headingId = titleId ?? autoId;
  const dialog = useFinanceDialog(onClose);
  const close = () => dialog.current?.close();

  return (
    <dialog
      ref={dialog}
      className={className}
      aria-labelledby={headingId}
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
    >
      <div className="dialog-heading">
        <div>
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          <h2 id={headingId}>{title}</h2>
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label="Tutup"
          disabled={pending}
          onClick={close}
        >
          <X size={ICON_MD} />
        </button>
      </div>
      {children(close)}
    </dialog>
  );
}
