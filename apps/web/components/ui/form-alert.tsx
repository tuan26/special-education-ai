"use client";

import { useEffect, useRef, type RefObject } from "react";
import { Alert } from "./feedback";

/** Form-level error that takes focus when it appears, so keyboard and screen-reader users land on it. */
export function FormAlert({
  message,
  tone = "danger",
}: {
  message: string | null;
  tone?: "danger" | "warning";
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message) ref.current?.focus();
  }, [message]);
  if (!message) return null;
  return (
    <div ref={ref} tabIndex={-1} className="outline-none focus-visible:outline-none">
      <Alert tone={tone}>{message}</Alert>
    </div>
  );
}

/**
 * Moves focus to the first invalid field after a failed validation. Call `focusFirstError()` after
 * setting field errors; it runs once React has rendered `aria-invalid`.
 */
export function focusFirstInvalid(formRef: RefObject<HTMLElement | null>) {
  requestAnimationFrame(() => {
    const el = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    el?.focus();
  });
}
