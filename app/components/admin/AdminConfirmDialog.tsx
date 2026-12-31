import type { ReactNode } from "react";

import {
  Dialog,
  DialogDescription,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/base-ui";

export function AdminConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  pending,
  confirmDisabled = false,
  children,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  pending: boolean;
  confirmDisabled?: boolean;
  children?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="admin-confirm-dialog">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        {children}
        <div className="admin-dialog-actions">
          <button
            className="admin-button admin-button-secondary"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancel
          </button>
          <button
            className="admin-button admin-button-primary"
            onClick={onConfirm}
            disabled={pending || confirmDisabled}
          >
            {pending ? "Saving…" : confirmLabel}
          </button>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
