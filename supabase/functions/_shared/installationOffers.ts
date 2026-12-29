import {limitedRentalFamily,currentRentalTier} from "./currentRentalRates.ts";
// Traditional-sauna offers for unsigned and future agreements. Signed snapshots
// remain authoritative. Keep offer identifiers stable in contract snapshots.
export const MARCH_INSTALLATION = "march_2027";
export const FAST_INSTALLATION_LABEL = "Installation within 1 week";
export const MARCH_INSTALLATION_LABEL = "March installation";
export function isTraditional(type: string) { return /traditional/.test(type) && !limitedRentalFamily(type); }
export function installationOffer(type: string, months: number, variant: string | null) {
  if (limitedRentalFamily(type)) return variant === null ? currentRentalTier(months,type) : null;
  if (!isTraditional(type)) return null;
  if (variant === MARCH_INSTALLATION) {
    if (months === 12) return { monthly: 400, installFee: 0 };
    if (months === 24) return { monthly: 300, installFee: 0 };
    return null;
  }
  return months === 36 && variant === null ? { monthly: 300, installFee: 0 } : null;
}
export function installationLabel(type: string, variant: string | null) {
  if (!isTraditional(type)) return null;
  return variant === MARCH_INSTALLATION ? `${MARCH_INSTALLATION_LABEL} 2027` : FAST_INSTALLATION_LABEL;
}
export function installationOfferError(type: string, months: number, variant: string | null, date: string) {
  if (variant === "february_2027") return "The February installation offer has been replaced. Choose March installation and regenerate the agreement.";
  if (variant !== MARCH_INSTALLATION) return null;
  if (!installationOffer(type, months, variant)) return "Choose a valid March installation term.";
  if (!/^2027-03-(2[1-9]|3[01])$/.test(date)) return "March pricing requires installation March 21–31, 2027, after the incoming batch arrives.";
  return null;
}
