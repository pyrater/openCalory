"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Borrador con guardado automático. Mantiene el texto local para que escribir
 * sea fluido y persiste en Dexie sin pulsar "Save":
 *  - `delayMs` después de la última tecla,
 *  - al perder el foco,
 *  - al desmontarse el componente o al ocultarse la app (pagehide / visibilitychange).
 */
function useDraftValue(
  value: string,
  onCommit: (value: string) => unknown,
  delayMs: number
) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  const [dirty, setDirty] = useState(false);
  const pendingRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commitRef = useRef(onCommit);

  useLayoutEffect(() => {
    commitRef.current = onCommit;
  }, [onCommit]);

  const flush = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (pendingRef.current !== null) {
      const next = pendingRef.current;
      pendingRef.current = null;
      void Promise.resolve(commitRef.current(next)).finally(() => setDirty(false));
    }
  }, []);

  useEffect(() => {
    const onHide = () => flush();
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [flush]);

  return {
    // Si el valor guardado cambia desde fuera (sync, otra pestaña) se refleja
    // mientras el usuario no está escribiendo.
    shown: focused || dirty ? draft : value,
    onFocus: () => {
      if (!dirty) setDraft(value);
      setFocused(true);
    },
    onChange: (next: string) => {
      setDraft(next);
      setDirty(true);
      pendingRef.current = next;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(flush, delayMs);
    },
    onBlur: () => {
      setFocused(false);
      flush();
    },
  };
}

export interface DraftInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "defaultValue"> {
  value: string;
  onCommit: (value: string) => unknown;
  delayMs?: number;
}

export function DraftInput({ value, onCommit, delayMs = 350, onBlur, onFocus, ...rest }: DraftInputProps) {
  const d = useDraftValue(value, onCommit, delayMs);
  return (
    <input
      {...rest}
      value={d.shown}
      onFocus={(e) => {
        d.onFocus();
        onFocus?.(e);
      }}
      onChange={(e) => d.onChange(e.target.value)}
      onBlur={(e) => {
        d.onBlur();
        onBlur?.(e);
      }}
    />
  );
}

export interface DraftTextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange" | "defaultValue"> {
  value: string;
  onCommit: (value: string) => unknown;
  delayMs?: number;
}

export function DraftTextarea({ value, onCommit, delayMs = 500, onBlur, onFocus, ...rest }: DraftTextareaProps) {
  const d = useDraftValue(value, onCommit, delayMs);
  return (
    <textarea
      {...rest}
      value={d.shown}
      onFocus={(e) => {
        d.onFocus();
        onFocus?.(e);
      }}
      onChange={(e) => d.onChange(e.target.value)}
      onBlur={(e) => {
        d.onBlur();
        onBlur?.(e);
      }}
    />
  );
}
