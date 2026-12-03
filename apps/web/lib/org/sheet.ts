import { APP_TIME_ZONE, formatDate } from "@/lib/format";

/** Data printed on the one-time activation sheet (FR-013a(b), D-11). */
export interface ActivationSheetData {
  orgName: string;
  displayName: string;
  username: string;
  activationCode: string;
  /** Present when new account recovery codes were issued (not on a resend). */
  recoveryCodes?: readonly string[] | null | undefined;
  expiresAt: string;
}

const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Values as printed: expiry date/time in the centre's time zone and the full activation URL. */
export function sheetFields(data: ActivationSheetData, origin: string) {
  const expires = new Date(data.expiresAt);
  const valid = !Number.isNaN(expires.getTime());
  return {
    expiresDate: valid ? formatDate(expires) : "",
    expiresTime: valid ? timeFormatter.format(expires) : "",
    activationUrl: `${origin.replace(/\/+$/, "")}/kich-hoat`,
    recoveryCodes: [...(data.recoveryCodes ?? [])],
  };
}
