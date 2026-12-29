// Owner-directed pricing for unsigned and future agreements. Signed agreements
// use their stored summary, never this lookup.
export const RENTAL_RATE_REVISION = 2026111802;
export const limitedRentalFamily = (type: string) => /infrared|_original$/.test(type);
export const isInfraredRental = (type: string) => /infrared/.test(type);
export function currentRentalTier(months: number, type = "") : { monthly: number; installFee: number } | null {
  if (limitedRentalFamily(type)) {
    const index = [6,12,24].indexOf(months);
    if (index < 0) return null;
    const rates = type === 'indoor_infrared_standard' ? [300,200,150] : [400,300,200];
    return {monthly: rates[index],installFee:0};
  }
  if (months === 6) return { monthly: 600, installFee: 500 };
  if (months === 12) return { monthly: 500, installFee: 0 };
  if (months === 24) return { monthly: 350, installFee: 0 };
  return null;
}

// Only explicit, model-scoped owner approvals stored on a protected booking
// override the current catalog. Legacy custom prices keep the rollout policy.
export function approvedMonthlyRate(options: unknown, months: number, type: string, variant: string | null = null): number | null {
  if (variant !== null || !Array.isArray(options)) return null;
  const matches = options.filter(option => option?.owner_approved === true && option?.sauna_type_id === type && option?.months === months);
  if (matches.length !== 1) return null;
  // A nonstandard infrared trial needs its own explicit owner approval flag.
  if (!currentRentalTier(months, type) && !(months === 3 && isInfraredRental(type) && matches[0].allow_nonstandard_term === true)) return null;
  const price = matches[0].monthly_price;
  return Number.isSafeInteger(price) && price > 0 ? price : null;
}
