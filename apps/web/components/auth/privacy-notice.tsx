import { Badge } from "@/components/ui/badge";
import { CheckboxField } from "@/components/ui/field";
import { vi } from "@/messages/vi";

const t = vi.auth.activate;

/** Personal-data notice (Decree 13/2023 style consent). Text is a sample until legal review (NB-03). */
export function PrivacyNotice({
  checked,
  onChange,
  error,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string | undefined;
}) {
  return (
    <section
      aria-labelledby="privacy-title"
      className="flex flex-col gap-3 rounded-control border border-line p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="privacy-title" className="font-semibold">
          {t.privacyTitle}
        </h2>
        <Badge tone="warning">{t.sampleBadge}</Badge>
      </div>
      <p className="text-sm text-ink-muted">{t.privacySample}</p>
      <CheckboxField
        label={t.privacyAccept}
        name="acceptPrivacyNotice"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        error={error}
      />
    </section>
  );
}
