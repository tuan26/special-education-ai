import type { FormEvent, ReactNode } from "react";

/** Step container of the import flow: a card on every width, a form when it has a submit handler. */
export function Card({ children, onSubmit }: { children: ReactNode; onSubmit?: (e: FormEvent) => void }) {
  const cls = "flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card sm:p-6";
  return onSubmit ? (
    <form noValidate onSubmit={onSubmit} className={cls}>
      {children}
    </form>
  ) : (
    <section className={cls}>{children}</section>
  );
}
