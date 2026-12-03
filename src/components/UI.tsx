import React from "react";
import { X, CheckCircle2, AlertTriangle, Info } from "lucide-react";

export interface ToastItem {
  id: string;
  message: string;
  type: "success" | "error" | "info";
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (!toasts.length) return null;
  return (
    <div
      className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      role="status"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start gap-3 rounded-xl border bg-[#0f1d2c] px-4 py-3 text-sm shadow-2xl transition-all duration-200 ${
            t.type === "error"
              ? "border-[#ff526b]/50 text-[#ffd5dc]"
              : t.type === "success"
                ? "border-[#00d890]/50 text-[#d4ffef]"
                : "border-[#263a4d] text-[#edf5fc]"
          }`}
        >
          <span className="mt-0.5 shrink-0">
            {t.type === "error" ? (
              <AlertTriangle className="h-4 w-4 text-[#ff526b]" />
            ) : t.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 text-[#00d890]" />
            ) : (
              <Info className="h-4 w-4 text-[#399bff]" />
            )}
          </span>
          <span className="flex-1 leading-snug">{t.message}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="Dismiss notification"
            className="text-[#8ca2b7] hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function StatusLabel({ status }: { status?: string }) {
  const s = String(status || "—").toLowerCase();
  const isPositive = ["approved", "completed", "active", "resolved", "open"].includes(s);
  const isWarning = ["pending", "inactive"].includes(s);
  const isNegative = ["rejected", "cancelled", "banned", "suspended", "disabled", "closed"].includes(s);

  const colorClass = isPositive
    ? "text-[#00d890]"
    : isWarning
      ? "text-[#ffc857]"
      : isNegative
        ? "text-[#ff526b]"
        : "text-[#8ca2b7]";

  return (
    <span className={`font-mono text-xs font-semibold capitalize tabular-nums ${colorClass}`}>
      {s}
    </span>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidth = "max-w-lg",
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-2xl border border-[#223548] bg-[#0f1c29] p-6 shadow-2xl`}
      >
        <div className="mb-5 flex items-center justify-between gap-4 border-b border-[#1d2e3f] pb-4">
          <h2 className="text-lg font-bold text-[#edf5fc]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[#8ca2b7] hover:bg-[#182a3c] hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title = "Confirm Action",
  message,
  confirmLabel = "Confirm",
  destructive = false,
  loading = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title?: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <p className="text-sm leading-relaxed text-[#b7cadb]">{message}</p>
      <div className="mt-6 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="rounded-lg border border-[#263a4d] bg-transparent px-4 py-2 text-sm font-semibold text-[#cbdbe8] hover:bg-[#172839] transition-colors whitespace-nowrap shrink-0"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={`rounded-lg px-4 py-2 text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
            destructive
              ? "bg-[#ff526b] text-white hover:bg-[#ff6b81]"
              : "bg-[#00d890] text-[#041810] hover:bg-[#17e8a2]"
          } disabled:opacity-50`}
        >
          {loading ? "Processing..." : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
