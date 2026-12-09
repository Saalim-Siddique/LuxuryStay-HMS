import { DEFAULT_PRICING_POLICY } from './constants';

export const mergePolicyDefaults = (policy = {}) => ({
  standardTax: {
    ...DEFAULT_PRICING_POLICY.standardTax,
    ...(policy?.standardTax || {}),
  },
  serviceCharge: {
    ...DEFAULT_PRICING_POLICY.serviceCharge,
    ...(policy?.serviceCharge || {}),
  },
  resortFee: {
    ...DEFAULT_PRICING_POLICY.resortFee,
    ...(policy?.resortFee || {}),
  },
  cityTax: {
    ...DEFAULT_PRICING_POLICY.cityTax,
    ...(policy?.cityTax || {}),
  },
  cancellationFee: {
    ...DEFAULT_PRICING_POLICY.cancellationFee,
    ...(policy?.cancellationFee || {}),
  },
  calculationPreferences: {
    ...DEFAULT_PRICING_POLICY.calculationPreferences,
    ...(policy?.calculationPreferences || {}),
    eligibleServiceCategories: Array.isArray(policy?.calculationPreferences?.eligibleServiceCategories)
      ? policy.calculationPreferences.eligibleServiceCategories
      : [...DEFAULT_PRICING_POLICY.calculationPreferences.eligibleServiceCategories],
  },
});

export const validatePricingPolicy = (rawPolicy) => {
  const p = mergePolicyDefaults(rawPolicy);
  const checkPercent = (val, label) => {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      return `${label} must be between 0 and 100%.`;
    }
    return null;
  };
  const checkAmount = (val, label) => {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) {
      return `${label} cannot be negative.`;
    }
    return null;
  };

  const err =
    checkPercent(p.standardTax.rate, 'Standard tax percentage') ||
    checkPercent(p.serviceCharge.rate, 'Service charge percentage') ||
    checkAmount(p.resortFee.amount, 'Resort fee amount') ||
    checkAmount(p.cityTax.amount, 'City tax amount') ||
    checkPercent(p.cancellationFee.percentage, 'Cancellation fee percentage');
  if (err) return err;

  const hrs = Number(p.cancellationFee.freeCancellationHours);
  if (!Number.isFinite(hrs) || hrs < 0 || hrs > 720) {
    return 'Free cancellation deadline must be between 0 and 720 hours.';
  }
  if (p.cityTax.basis === 'perChildPerNight' && p.cityTax.exemptChildren) {
    return 'Children cannot be exempt when City Tax is calculated per child/night.';
  }
  return null;
};
