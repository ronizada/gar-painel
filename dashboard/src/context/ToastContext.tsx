import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Check, AlertCircle, Info, X } from "lucide-react";

type ToastVariant = "default" | "success" | "error";

interface ToastItem {
  id: number;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  toast: (options: { title: string; description?: string; variant?: ToastVariant }) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    ({
      title,
      description,
      variant = "default",
    }: {
      title: string;
      description?: string;
      variant?: ToastVariant;
    }) => {
      const id = nextId.current++;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      window.setTimeout(() => {
        dismiss(id);
      }, 4200);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            role="status"
            className="animate-toast pointer-events-auto flex items-start gap-3 rounded-lg border px-3.5 py-3"
            style={{
              backgroundColor: "var(--bg-popover)",
              borderColor:
                item.variant === "error"
                  ? "var(--status-danger-border)"
                  : item.variant === "success"
                    ? "var(--status-active-border)"
                    : "var(--border-default)",
              boxShadow: "var(--shadow-popover)",
            }}
          >
            <span
              className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md"
              style={{
                backgroundColor:
                  item.variant === "error"
                    ? "var(--status-danger-bg)"
                    : item.variant === "success"
                      ? "var(--status-active-bg)"
                      : "var(--bg-elevated)",
                color:
                  item.variant === "error"
                    ? "var(--status-danger-text)"
                    : item.variant === "success"
                      ? "var(--status-active-text)"
                      : "var(--text-primary)",
              }}
            >
              {item.variant === "success" ? (
                <Check className="size-3.5" />
              ) : item.variant === "error" ? (
                <AlertCircle className="size-3.5" />
              ) : (
                <Info className="size-3.5" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium leading-snug text-[var(--text-primary)]">
                {item.title}
              </p>
              {item.description && (
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {item.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              aria-label="Fechar notificação"
              className="pressable rounded-md p-1 text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast deve ser utilizado dentro de ToastProvider");
  return ctx;
}
