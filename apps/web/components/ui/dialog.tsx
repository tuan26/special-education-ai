"use client";

import * as AlertDialog from "@radix-ui/react-alert-dialog";
import type { FormEvent, ReactNode } from "react";
import { vi } from "@/messages/vi";
import { Button } from "./button";
import { Alert } from "./feedback";

/** Bottom sheet on phones (one thumb, U2), centred dialog from 640 px. */
export const overlayClass = "fixed inset-0 z-50 bg-black/40";
export const contentClass =
  "fixed inset-x-4 bottom-4 z-50 mx-auto max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto rounded-card bg-surface p-6 shadow-card sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:-translate-x-1/2 sm:-translate-y-1/2";

/**
 * Confirmation dialog that states the consequence (ux-design.md §Design system). Stays open while
 * `busy`, shows `error` inline, and may hold extra fields (e.g. a reason) as children.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  busyLabel = vi.common.saving,
  variant = "primary",
  busy = false,
  error,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  busyLabel?: string;
  variant?: "primary" | "danger";
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onConfirm();
  }
  return (
    <AlertDialog.Root open={open} onOpenChange={(o) => (busy ? undefined : onOpenChange(o))}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={overlayClass} />
        <AlertDialog.Content className={contentClass}>
          <form onSubmit={submit} noValidate>
            <AlertDialog.Title className="text-lg font-semibold">{title}</AlertDialog.Title>
            <AlertDialog.Description className="mt-2 text-ink-muted">{description}</AlertDialog.Description>
            {children ? <div className="mt-4 flex flex-col gap-4">{children}</div> : null}
            {error ? (
              <Alert tone="danger" className="mt-4">
                {error}
              </Alert>
            ) : null}
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <AlertDialog.Cancel asChild>
                <Button type="button" variant="secondary" disabled={busy}>
                  {vi.common.cancel}
                </Button>
              </AlertDialog.Cancel>
              <Button type="submit" variant={variant} loading={busy} loadingText={busyLabel}>
                {confirmLabel}
              </Button>
            </div>
          </form>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
