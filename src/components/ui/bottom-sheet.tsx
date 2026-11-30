"use client";

import React, { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { EASE_EXPRESSIVE, SPRING_SHEET, isTestEnvironment } from "@/lib/motion";
import { useFocusTrap } from "@/hooks/use-focus-trap";

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  dataTestId?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
  solid?: boolean;
  /** Ancho máximo en escritorio. */
  size?: "md" | "lg";
}

/**
 * Hoja inferior (móvil) / modal centrado (escritorio) con el mismo lenguaje
 * visual que los drawers existentes de la app.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  icon,
  dataTestId,
  footer,
  children,
  size = "md",
  solid = false,
}: BottomSheetProps) {
  const isTest = isTestEnvironment();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(sheetRef, open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Portal a <body>: el contenido de las páginas vive dentro de un contenedor
  // con transform (transiciones), que si no dejaría la hoja bajo la barra inferior.
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          data-testid={dataTestId}
          initial={isTest ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={isTest ? undefined : { opacity: 0 }}
          transition={{ duration: 0.22, ease: EASE_EXPRESSIVE }}
          className="modal-viewport-overlay z-50 flex flex-col justify-end sm:items-center sm:justify-center sm:p-6 bg-black/72"
          onClick={onClose}
        >
          <motion.div
            ref={sheetRef}
            initial={isTest ? false : { opacity: 0, y: 48, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={isTest ? undefined : { opacity: 0, y: 36, scale: 0.96 }}
            transition={SPRING_SHEET}
            className={`w-full ${
              size === "lg" ? "max-w-2xl" : "max-w-lg"
            } mx-auto ${solid ? "border border-border bg-background shadow-xl" : "surface-elevated-sheet"} rounded-t-3xl sm:rounded-3xl px-4 sm:px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5 max-h-[92dvh] flex flex-col`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-9 h-1 rounded-full bg-border mx-auto mb-3 shrink-0 sm:hidden" aria-hidden="true" />
            <div className="shrink-0 flex items-center justify-between gap-3 pb-3 border-b border-border">
              <div className="flex items-center gap-2.5 min-w-0">
                {icon && (
                  <div className="w-8 h-8 rounded-xl bg-surface-sub flex items-center justify-center text-foreground shrink-0">
                    {icon}
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-foreground truncate">{title}</h2>
                  {subtitle && <p className="text-[11px] text-muted-foreground truncate">{subtitle}</p>}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar"
                className="touch-target tactile-press p-1.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-surface-sub shrink-0"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="pt-4 flex-1 min-h-0 overflow-y-auto overscroll-contain">{children}</div>
            {footer && <div className="shrink-0 pt-3 border-t border-border mt-3">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

const noopSubscribe = () => () => {};
