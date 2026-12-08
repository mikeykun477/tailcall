import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

export interface Toast {
  id: number;
  kind: "success" | "error" | "info";
  title: string;
  message?: string;
  link?: { label: string; href: string };
}

interface ToastApi {
  push: (t: Omit<Toast, "id">) => void;
  success: (title: string, message?: string, link?: Toast["link"]) => void;
  error: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
}

const Ctx = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { ...t, id }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), 9000);
  }, []);

  const api: ToastApi = {
    push,
    success: (title, message, link) => push({ kind: "success", title, message, link }),
    error: (title, message) => push({ kind: "error", title, message }),
    info: (title, message) => push({ kind: "info", title, message }),
  };

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite" data-testid="tx-toast">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            <div className="toast-title">{t.title}</div>
            {t.message && <div className="toast-msg">{t.message}</div>}
            {t.link && (
              <a className="toast-link" href={t.link.href} target="_blank" rel="noreferrer">
                {t.link.label} ↗
              </a>
            )}
            <button
              className="toast-close"
              aria-label="Dismiss"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}

export function errMessage(e: unknown): string {
  if (e instanceof Error) {
    // Anchor errors carry logs; surface the first readable line.
    const anyE = e as Error & { error?: { errorMessage?: string }; logs?: string[] };
    if (anyE.error?.errorMessage) return anyE.error.errorMessage;
    return e.message.length > 240 ? `${e.message.slice(0, 240)}…` : e.message;
  }
  return String(e);
}
