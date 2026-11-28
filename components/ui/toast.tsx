"use client";
import * as T from "@radix-ui/react-toast";
import { createContext, useCallback, useContext, useState } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { cn } from "@/lib/cn";

type Toast = { id: number; tone: "success" | "error" | "info"; title: string; body?: string; action?: { label: string; onClick: () => void } };
const Ctx = createContext<(t: Omit<Toast, "id">) => void>(() => {});
export const useToast = () => useContext(Ctx);

const tone = {
  success: { Icon: CheckCircle2, cls: "text-fg-success" },
  error: { Icon: AlertCircle, cls: "text-fg-danger" },
  info: { Icon: Info, cls: "text-fg-info" },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, "id">) => setToasts((x) => [...x, { ...t, id: Date.now() + Math.random() }]), []);
  return (
    <Ctx.Provider value={push}>
      <T.Provider swipeDirection="left" duration={6000}>
        {children}
        {toasts.map((t) => {
          const { Icon, cls } = tone[t.tone];
          return (
            <T.Root
              key={t.id}
              type={t.tone === "error" ? "foreground" : "background"}
              duration={t.tone === "error" ? 10000 : 6000}
              onOpenChange={(o) => !o && setToasts((x) => x.filter((y) => y.id !== t.id))}
              className="flex w-[360px] items-start gap-3 rounded-md bg-surface-overlay p-3 shadow-pop"
            >
              <Icon className={cn("mt-0.5 size-5 shrink-0", cls)} aria-hidden />
              <div className="min-w-0 flex-1">
                <T.Title className="font-semibold">{t.title}</T.Title>
                {t.body && <T.Description className="mt-0.5 text-fg-muted">{t.body}</T.Description>}
                {t.action && (
                  <T.Action altText={t.action.label} asChild>
                    <button className="mt-2 font-semibold text-fg-accent hover:underline" onClick={t.action.onClick}>{t.action.label}</button>
                  </T.Action>
                )}
              </div>
              <T.Close aria-label="Dismiss" className="rounded-xs p-0.5 text-fg-muted hover:bg-surface-hover"><X className="size-4" aria-hidden /></T.Close>
            </T.Root>
          );
        })}
        <T.Viewport className="fixed bottom-4 left-4 z-(--z-toast) flex flex-col gap-2 outline-none" />
      </T.Provider>
    </Ctx.Provider>
  );
}
