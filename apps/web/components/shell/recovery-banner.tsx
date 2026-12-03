"use client";

import Link from "next/link";
import { Alert } from "@/components/ui/feedback";
import type { SessionView } from "@/lib/api/session";
import { format, vi } from "@/messages/vi";

const t = vi.recoverySetup;

/**
 * FR-013c(a): tells the person which recovery methods are missing (admin actions answer 403
 * recovery_setup_required until done) and reminds them when account recovery codes run low.
 */
export function RecoveryBanner({
  session,
  onProfile = false,
}: {
  session: SessionView;
  onProfile?: boolean;
}) {
  const { missing, accountCodesLow, accountCodesRemaining, mfaCodesLow, mfaCodesRemaining } =
    session.recovery;
  if (!missing.length && !accountCodesLow && !mfaCodesLow) return null;
  return (
    <div className="flex flex-col gap-3">
      {missing.length ? (
        <Alert tone="warning" title={t.title}>
          <ul className="ml-5 list-disc">
            {missing.map((m) => (
              <li key={m}>{t[m]}</li>
            ))}
          </ul>
          <p className="mt-1">{t.body}</p>
          {onProfile ? null : (
            <Link
              href="/ca-nhan#security"
              className="mt-1 inline-flex min-h-12 items-center font-semibold text-brand underline"
            >
              {t.action}
            </Link>
          )}
        </Alert>
      ) : null}
      {accountCodesLow ? (
        <Alert tone="warning" title={t.codesLowTitle}>
          <p>{format(t.codesLowBody, { n: accountCodesRemaining ?? 0 })}</p>
          {onProfile ? null : (
            <Link
              href="/ca-nhan#account-codes"
              className="mt-1 inline-flex min-h-12 items-center font-semibold text-brand underline"
            >
              {t.codesLowAction}
            </Link>
          )}
        </Alert>
      ) : null}
      {mfaCodesLow ? (
        <Alert tone="warning" title={t.mfaCodesLowTitle}>
          <p>{format(t.mfaCodesLowBody, { n: mfaCodesRemaining ?? 0 })}</p>
          {onProfile ? null : (
            <Link
              href="/ca-nhan#security"
              className="mt-1 inline-flex min-h-12 items-center font-semibold text-brand underline"
            >
              {t.codesLowAction}
            </Link>
          )}
        </Alert>
      ) : null}
    </div>
  );
}
