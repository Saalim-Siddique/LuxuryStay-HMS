import { ADDITIONAL_SERVICE_CATEGORIES } from '../../utils/constants';
import { mergePolicyDefaults } from '../../utils/pricingPolicy';
import { formatMoney } from './portalConfig';

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

const computePolicyPreview = (policy) => {
  const p = mergePolicyDefaults(policy);
  const nights = 2;
  const adults = 2;
  const children = 1;
  const roomSubtotal = 400; // 2 nights * 200
  const serviceTotal = 50;
  const discount = 20;

  const svcAppliesToServices =
    p.calculationPreferences.includeAdditionalServicesInServiceCharge ||
    p.serviceCharge.appliesTo === 'roomAndServices';
  const rawSvcBase = svcAppliesToServices ? roomSubtotal + serviceTotal : roomSubtotal;
  const svcBase =
    p.calculationPreferences.discountApplication === 'beforeServiceCharge'
      ? Math.max(0, rawSvcBase - discount)
      : rawSvcBase;
  const serviceCharge = p.serviceCharge.enabled ? round2(svcBase * (Number(p.serviceCharge.rate) / 100)) : 0;

  const resortUnits = p.resortFee.basis === 'perGuestPerNight' ? (adults + children) * nights : nights;
  const resortFee = p.resortFee.enabled ? round2(Number(p.resortFee.amount) * resortUnits) : 0;

  const cityGuests =
    p.cityTax.basis === 'perAdultPerNight'
      ? adults
      : p.cityTax.basis === 'perChildPerNight'
        ? children
        : p.cityTax.exemptChildren
          ? adults
          : adults + children;
  const cityTax = p.cityTax.enabled ? round2(Number(p.cityTax.amount) * cityGuests * nights) : 0;

  let taxBase =
    roomSubtotal +
    (p.standardTax.applyToAdditionalServices ? serviceTotal : 0) +
    (p.standardTax.applyToServiceCharge ? serviceCharge : 0) +
    (p.standardTax.applyToResortFee ? resortFee : 0) +
    (p.standardTax.applyToCityTax ? cityTax : 0);
  if (p.calculationPreferences.discountTaxApplication === 'beforeTax') {
    taxBase = Math.max(0, taxBase - discount);
  }
  const standardTax = p.standardTax.enabled ? round2(taxBase * (Number(p.standardTax.rate) / 100)) : 0;
  const total = round2(Math.max(0, roomSubtotal + serviceTotal + serviceCharge + resortFee + cityTax + standardTax - discount));
  return { roomSubtotal, serviceTotal, serviceCharge, resortFee, cityTax, standardTax, discount, total };
};

const PricingPolicyEditor = ({
  policy,
  currency = 'USD',
  onChange,
  title = 'Pricing & Tax Configuration',
  subtitle = 'Configure how taxes, fees, discounts, and late cancellation penalties are calculated. Updates apply to future bookings only; existing bookings retain their saved snapshot.',
}) => {
  const p = mergePolicyDefaults(policy);
  const preview = computePolicyPreview(p);

  const updateSection = (section, patch) => {
    const next = mergePolicyDefaults({
      ...p,
      [section]: { ...p[section], ...patch },
    });

    // Keep synchronized fields consistent
    if (section === 'serviceCharge') {
      if (patch.taxable !== undefined) {
        next.standardTax.applyToServiceCharge = Boolean(patch.taxable);
      }
      if (patch.appliesTo !== undefined) {
        next.calculationPreferences.includeAdditionalServicesInServiceCharge =
          patch.appliesTo === 'roomAndServices';
      }
    } else if (section === 'resortFee' && patch.taxable !== undefined) {
      next.standardTax.applyToResortFee = Boolean(patch.taxable);
    } else if (section === 'cityTax') {
      if (patch.taxable !== undefined) {
        next.standardTax.applyToCityTax = Boolean(patch.taxable);
      }
      if (patch.basis === 'perChildPerNight') {
        next.cityTax.exemptChildren = false;
      }
    } else if (section === 'standardTax') {
      if (patch.applyToServiceCharge !== undefined) {
        next.serviceCharge.taxable = Boolean(patch.applyToServiceCharge);
      }
      if (patch.applyToResortFee !== undefined) {
        next.resortFee.taxable = Boolean(patch.applyToResortFee);
      }
      if (patch.applyToCityTax !== undefined) {
        next.cityTax.taxable = Boolean(patch.applyToCityTax);
      }
    } else if (section === 'calculationPreferences') {
      if (patch.includeAdditionalServicesInServiceCharge !== undefined) {
        next.serviceCharge.appliesTo = patch.includeAdditionalServicesInServiceCharge
          ? 'roomAndServices'
          : 'roomOnly';
      }
    }

    onChange(next);
  };

  const toggleCategory = (cat) => {
    const current = new Set(p.calculationPreferences.eligibleServiceCategories || []);
    if (current.has(cat)) current.delete(cat);
    else current.add(cat);
    updateSection('calculationPreferences', { eligibleServiceCategories: [...current] });
  };

  const childExemptionSupported = p.cityTax.basis === 'perGuestPerNight';

  return (
    <div className="portal-policy-editor">
      <div className="portal-policy-editor__header">
        <div>
          <strong>{title}</strong>
          <p className="portal-help mb-0">{subtitle}</p>
        </div>
      </div>

      <div className="portal-policy-grid">
        {/* 1. Standard Tax */}
        <section className="portal-policy-card" aria-label="Standard Tax settings">
          <div className="portal-policy-card__top">
            <div>
              <strong>Standard Tax</strong>
              <small>Primary hospitality/VAT tax rate and fee taxability</small>
            </div>
            <label className="portal-toggle">
              <input
                type="checkbox"
                checked={p.standardTax.enabled}
                onChange={(e) => updateSection('standardTax', { enabled: e.target.checked })}
              />
              Enabled
            </label>
          </div>
          <label>
            Standard tax percentage (%)
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={p.standardTax.rate}
              onChange={(e) => updateSection('standardTax', { rate: Number(e.target.value) })}
            />
          </label>
          <div className="portal-policy-checks">
            <span>Taxability controls (when Standard Tax is enabled):</span>
            <label className="portal-toggle">
              <input
                type="checkbox"
                checked={p.standardTax.applyToServiceCharge}
                onChange={(e) =>
                  updateSection('standardTax', { applyToServiceCharge: e.target.checked })
                }
              />
              Apply standard tax to Service Charge
            </label>
            <label className="portal-toggle">
              <input
                type="checkbox"
                checked={p.standardTax.applyToResortFee}
                onChange={(e) =>
                  updateSection('standardTax', { applyToResortFee: e.target.checked })
                }
              />
              Apply standard tax to Resort Fee
            </label>
            <label className="portal-toggle">
              <input
                type="checkbox"
                checked={p.standardTax.applyToCityTax}
                onChange={(e) =>
                  updateSection('standardTax', { applyToCityTax: e.target.checked })
                }
              />
              Apply standard tax to City Tax
            </label>
            <label className="portal-toggle">
              <input
                type="checkbox"
                checked={p.standardTax.applyToAdditionalServices}
                onChange={(e) =>
                  updateSection('standardTax', { applyToAdditionalServices: e.target.checked })
                }
              />
              Apply standard tax to Additional Services
            </label>
          </div>
        </section>

        {/* 2. Service Charge */}
        <section className="portal-policy-card" aria-label="Service Charge settings">
          <div className="portal-policy-card__top">
            <div>
              <strong>Service Charge</strong>
              <small>Percentage service fee on room or room + services</small>
            </div>
            <label className="portal-toggle">
              <input
                type="checkbox"
                checked={p.serviceCharge.enabled}
                onChange={(e) => updateSection('serviceCharge', { enabled: e.target.checked })}
              />
              Enabled
            </label>
          </div>
          <label>
            Service charge percentage (%)
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={p.serviceCharge.rate}
              onChange={(e) => updateSection('serviceCharge', { rate: Number(e.target.value) })}
            />
          </label>
          <label>
            Applies to
            <select
              value={p.serviceCharge.appliesTo}
              onChange={(e) => updateSection('serviceCharge', { appliesTo: e.target.value })}
            >
              <option value="roomOnly">Room only</option>
              <option value="roomAndServices">Room + eligible additional services</option>
            </select>
          </label>
          <label className="portal-toggle">
            <input
              type="checkbox"
              checked={p.serviceCharge.taxable}
              onChange={(e) => updateSection('serviceCharge', { taxable: e.target.checked })}
            />
            Standard tax applies to service charge
          </label>
        </section>

        {/* 3. Resort Fee */}
        <section className="portal-policy-card" aria-label="Resort Fee settings">
          <div className="portal-policy-card__top">
            <div>
              <strong>Resort Fee</strong>
              <small>Fixed property/amenity fee per room or per guest</small>
            </div>
            <label className="portal-toggle">
              <input
                type="checkbox"
                checked={p.resortFee.enabled}
                onChange={(e) => updateSection('resortFee', { enabled: e.target.checked })}
              />
              Enabled
            </label>
          </div>
          <label>
            Resort fee amount ({currency})
            <input
              type="number"
              min="0"
              step="0.01"
              value={p.resortFee.amount}
              onChange={(e) => updateSection('resortFee', { amount: Number(e.target.value) })}
            />
          </label>
          <label>
            Calculation basis
            <select
              value={p.resortFee.basis}
              onChange={(e) => updateSection('resortFee', { basis: e.target.value })}
            >
              <option value="perRoomPerNight">Per room / night</option>
              <option value="perGuestPerNight">Per guest / night</option>
            </select>
          </label>
          <label className="portal-toggle">
            <input
              type="checkbox"
              checked={p.resortFee.taxable}
              onChange={(e) => updateSection('resortFee', { taxable: e.target.checked })}
            />
            Standard tax applies to resort fee
          </label>
        </section>

        {/* 4. City Tax */}
        <section className="portal-policy-card" aria-label="City Tax settings">
          <div className="portal-policy-card__top">
            <div>
              <strong>City Tax</strong>
              <small>Municipal occupancy tax by guest classification</small>
            </div>
            <label className="portal-toggle">
              <input
                type="checkbox"
                checked={p.cityTax.enabled}
                onChange={(e) => updateSection('cityTax', { enabled: e.target.checked })}
              />
              Enabled
            </label>
          </div>
          <label>
            City tax amount ({currency})
            <input
              type="number"
              min="0"
              step="0.01"
              value={p.cityTax.amount}
              onChange={(e) => updateSection('cityTax', { amount: Number(e.target.value) })}
            />
          </label>
          <label>
            Calculation basis
            <select
              value={p.cityTax.basis}
              onChange={(e) => updateSection('cityTax', { basis: e.target.value })}
            >
              <option value="perGuestPerNight">Per guest / night</option>
              <option value="perAdultPerNight">Per adult / night</option>
              <option value="perChildPerNight">Per child / night</option>
            </select>
          </label>
          <label className="portal-toggle">
            <input
              type="checkbox"
              checked={p.cityTax.exemptChildren}
              disabled={!childExemptionSupported}
              onChange={(e) => updateSection('cityTax', { exemptChildren: e.target.checked })}
            />
            Exempt children{' '}
            {p.cityTax.basis === 'perAdultPerNight'
              ? '(adults-only basis already excludes children)'
              : p.cityTax.basis === 'perChildPerNight'
                ? '(not available for per-child basis)'
                : '(applies to per-guest/night)'}
          </label>
          <label className="portal-toggle">
            <input
              type="checkbox"
              checked={p.cityTax.taxable}
              onChange={(e) => updateSection('cityTax', { taxable: e.target.checked })}
            />
            Standard tax applies to city tax
          </label>
        </section>

        {/* 5. Cancellation Fee */}
        <section className="portal-policy-card" aria-label="Cancellation Fee settings">
          <div className="portal-policy-card__top">
            <div>
              <strong>Cancellation Fee</strong>
              <small>Penalty applied only after the free cancellation deadline</small>
            </div>
            <label className="portal-toggle">
              <input
                type="checkbox"
                checked={p.cancellationFee.enabled}
                onChange={(e) => updateSection('cancellationFee', { enabled: e.target.checked })}
              />
              Enabled
            </label>
          </div>
          <label>
            Cancellation fee percentage (%)
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={p.cancellationFee.percentage}
              onChange={(e) =>
                updateSection('cancellationFee', { percentage: Number(e.target.value) })
              }
            />
          </label>
          <label>
            Calculation basis
            <select
              value={p.cancellationFee.basis}
              onChange={(e) => updateSection('cancellationFee', { basis: e.target.value })}
            >
              <option value="roomSubtotal">Room subtotal</option>
              <option value="discountedRoomSubtotal">Discounted room subtotal</option>
              <option value="totalBookingAmount">Total booking amount</option>
            </select>
          </label>
          <label>
            Free cancellation deadline (hours before check-in)
            <input
              type="number"
              min="0"
              max="720"
              step="1"
              value={p.cancellationFee.freeCancellationHours}
              onChange={(e) =>
                updateSection('cancellationFee', { freeCancellationHours: Number(e.target.value) })
              }
            />
          </label>
          <p className="portal-help mb-0">
            Deposits are applied toward any due fee without automatic refunds or card charges. Excess deposits remain recorded as refundable credit for manual staff review.
          </p>
        </section>

        {/* 6. Calculation Preferences */}
        <section className="portal-policy-card" aria-label="Calculation Preferences">
          <div className="portal-policy-card__top">
            <div>
              <strong>Calculation Preferences</strong>
              <small>Service-charge eligibility and discount ordering rules</small>
            </div>
          </div>
          <label className="portal-toggle">
            <input
              type="checkbox"
              checked={p.calculationPreferences.includeAdditionalServicesInServiceCharge}
              onChange={(e) =>
                updateSection('calculationPreferences', {
                  includeAdditionalServicesInServiceCharge: e.target.checked,
                })
              }
            />
            Include eligible additional services in service-charge base
          </label>
          <label>
            Discount timing vs. service charge
            <select
              value={p.calculationPreferences.discountApplication}
              onChange={(e) =>
                updateSection('calculationPreferences', { discountApplication: e.target.value })
              }
            >
              <option value="afterServiceCharge">Apply discounts after service charges</option>
              <option value="beforeServiceCharge">Apply discounts before service charges</option>
            </select>
          </label>
          <label>
            Discount timing vs. standard tax
            <select
              value={p.calculationPreferences.discountTaxApplication}
              onChange={(e) =>
                updateSection('calculationPreferences', { discountTaxApplication: e.target.value })
              }
            >
              <option value="afterTax">Apply discounts after standard tax (courtesy discount)</option>
              <option value="beforeTax">Apply discounts before standard tax (reduces taxable base)</option>
            </select>
          </label>
          <div className="portal-policy-checks">
            <span>Eligible additional service categories (when included):</span>
            {ADDITIONAL_SERVICE_CATEGORIES.map(([cat, label]) => (
              <label className="portal-toggle" key={cat}>
                <input
                  type="checkbox"
                  disabled={!p.calculationPreferences.includeAdditionalServicesInServiceCharge}
                  checked={(p.calculationPreferences.eligibleServiceCategories || []).includes(cat)}
                  onChange={() => toggleCategory(cat)}
                />
                {label}
              </label>
            ))}
          </div>
        </section>
      </div>

      <div className="portal-policy-preview" aria-label="Sample stay calculation preview">
        <div className="portal-policy-preview__title">
          <strong>Live Policy Preview</strong>
          <span>Sample: 2 nights @ {formatMoney(200, currency)}, 2 adults, 1 child, {formatMoney(50, currency)} service, {formatMoney(20, currency)} discount</span>
        </div>
        <div className="portal-policy-preview__rows">
          <span>Room: <strong>{formatMoney(preview.roomSubtotal, currency)}</strong></span>
          <span>Services: <strong>{formatMoney(preview.serviceTotal, currency)}</strong></span>
          <span>Service Charge: <strong>{formatMoney(preview.serviceCharge, currency)}</strong></span>
          <span>Resort Fee: <strong>{formatMoney(preview.resortFee, currency)}</strong></span>
          <span>City Tax: <strong>{formatMoney(preview.cityTax, currency)}</strong></span>
          <span>Standard Tax: <strong>{formatMoney(preview.standardTax, currency)}</strong></span>
          <span>Discount: <strong>−{formatMoney(preview.discount, currency)}</strong></span>
          <span>Estimated Total: <strong>{formatMoney(preview.total, currency)}</strong></span>
        </div>
      </div>
    </div>
  );
};

export default PricingPolicyEditor;
