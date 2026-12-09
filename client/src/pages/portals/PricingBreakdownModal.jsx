import { useState } from 'react';
import Modal from '../../components/common/Modal';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import { ROLES } from '../../utils/constants';
import { cleanLabel, formatMoney } from './portalConfig';

const BASIS_LABELS = {
  perRoomPerNight: 'per room/night',
  perGuestPerNight: 'per guest/night',
  perAdultPerNight: 'per adult/night',
  perChildPerNight: 'per child/night',
  roomSubtotal: 'room subtotal',
  discountedRoomSubtotal: 'discounted room subtotal',
  totalBookingAmount: 'total booking amount',
  roomOnly: 'room only',
  roomAndServices: 'room + eligible services',
};

const PricingBreakdownModal = ({
  target, // { type: 'booking' | 'invoice', record }
  userRole,
  busy = false,
  onClose,
  onReprice,
}) => {
  const [repriceReason, setRepriceReason] = useState('');
  const [useCurrentRate, setUseCurrentRate] = useState(false);

  if (!target?.record) return null;

  const { type, record } = target;
  const currency = record.currency || record.hotel?.currency || 'PKR';
  const snapshot = record.pricingSnapshot || null;
  const breakdown = snapshot?.breakdown || null;
  const policy = snapshot?.policy || null;

  const isBooking = type === 'booking';
  const isManagerPlus = [ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN].includes(userRole);
  const canReprice =
    isBooking &&
    isManagerPlus &&
    !['checkedOut', 'cancelled', 'noShow'].includes(record.status);

  const roomSubtotal =
    breakdown?.roomSubtotal ??
    (isBooking
      ? record.subtotal
      : (record.lineItems || [])
          .filter((li) => li.category === 'room')
          .reduce((s, li) => s + Number(li.total || 0), 0));

  const additionalServiceLines = isBooking
    ? []
    : (record.lineItems || []).filter((li) =>
        ['service', 'food', 'laundry', 'restaurant', 'other'].includes(li.category)
      );

  const cancellationLines = isBooking
    ? []
    : (record.lineItems || []).filter((li) => li.category === 'cancellationFee');

  const nights = record.totalNights ?? record.bookingSnapshot?.totalNights ?? 1;
  const adults = record.adults ?? record.bookingSnapshot?.adults ?? 1;
  const children = record.children ?? record.bookingSnapshot?.children ?? 0;
  const ratePerNight = record.ratePerNight ?? record.bookingSnapshot?.ratePerNight ?? 0;

  const serviceChargeAmt = Number(record.serviceChargeAmount ?? breakdown?.serviceCharge?.amount ?? 0);
  const resortFeeAmt = Number(record.resortFeeAmount ?? breakdown?.resortFee?.amount ?? 0);
  const cityTaxAmt = Number(record.cityTaxAmount ?? breakdown?.cityTax?.amount ?? 0);
  const taxAmt = Number(record.taxAmount ?? breakdown?.standardTax?.amount ?? 0);
  const discountAmt = Number(record.discountAmount ?? breakdown?.discountAmount ?? 0);
  const totalAmt = Number(record.totalAmount ?? 0);
  const paidAmt = Number(record.amountPaid ?? 0);
  const balanceAmt = Number(record.balanceDue ?? 0);
  const creditAmt = Number(record.refundableCredit ?? 0);

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="lg"
      title={
        isBooking
          ? `Reservation Pricing · ${record.bookingNumber}`
          : `Invoice Breakdown · ${record.invoiceNumber}`
      }
      subtitle={
        snapshot?.capturedAt
          ? `Policy snapshot captured ${new Date(snapshot.capturedAt).toLocaleString()} (${cleanLabel(
              snapshot.source || 'snapshot'
            )})`
          : 'Historical pricing breakdown'
      }
      footer={
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="portal-breakdown">
        <div className="portal-breakdown__meta">
          <div>
            <span>Guest</span>
            <strong>
              {record.guest?.fullName || record.guestSnapshot?.fullName || 'Guest'}
            </strong>
          </div>
          <div>
            <span>Stay &amp; Occupancy</span>
            <strong>
              {nights} {nights === 1 ? 'night' : 'nights'} · {adults} adult{adults === 1 ? '' : 's'}
              {children > 0 ? `, ${children} child${children === 1 ? '' : 'ren'}` : ''}
            </strong>
          </div>
          <div>
            <span>Status</span>
            <Badge status={record.status} size="sm" />
          </div>
          <div>
            <span>Currency</span>
            <strong>{currency}</strong>
          </div>
        </div>

        <div className="portal-breakdown__rows">
          {!record.isCancellationInvoice && (
            <div className="portal-breakdown__row">
              <div>
                Room Stay ({nights} × {formatMoney(ratePerNight, currency)})
                {record.roomType?.name || record.bookingSnapshot?.roomTypeName ? (
                  <small>{record.roomType?.name || record.bookingSnapshot?.roomTypeName}</small>
                ) : null}
              </div>
              <strong>{formatMoney(roomSubtotal, currency)}</strong>
            </div>
          )}

          {additionalServiceLines.map((line, idx) => (
            <div className="portal-breakdown__row" key={line.id || line._id || idx}>
              <div>
                {line.description} (×{line.quantity})
                <small>
                  {cleanLabel(line.category)}
                  {line.eligibleForServiceCharge === false ? ' · Service-charge exempt' : ''}
                  {line.isTaxable === false ? ' · Tax-exempt' : ''}
                </small>
              </div>
              <strong>{formatMoney(line.total, currency)}</strong>
            </div>
          ))}

          {cancellationLines.map((line, idx) => (
            <div className="portal-breakdown__row" key={line.id || line._id || idx}>
              <div>
                {line.description}
                {line.notes && <small>{line.notes}</small>}
              </div>
              <strong>{formatMoney(line.total, currency)}</strong>
            </div>
          ))}

          {serviceChargeAmt > 0 && (
            <div className="portal-breakdown__row">
              <div>
                Service Charge ({breakdown?.serviceCharge?.effectiveRate ?? breakdown?.serviceCharge?.rate ?? 0}%)
                <small>
                  Applies to{' '}
                  {BASIS_LABELS[breakdown?.serviceCharge?.appliesTo] || 'room'} ·{' '}
                  {breakdown?.serviceCharge?.taxable ? 'Taxable' : 'Tax-exempt'}
                </small>
              </div>
              <strong>{formatMoney(serviceChargeAmt, currency)}</strong>
            </div>
          )}

          {resortFeeAmt > 0 && (
            <div className="portal-breakdown__row">
              <div>
                Resort Fee ({breakdown?.resortFee?.units ?? nights} units @{' '}
                {formatMoney(breakdown?.resortFee?.rate ?? 0, currency)})
                <small>
                  Basis: {BASIS_LABELS[breakdown?.resortFee?.basis] || 'per room/night'} ·{' '}
                  {breakdown?.resortFee?.taxable ? 'Taxable' : 'Tax-exempt'}
                </small>
              </div>
              <strong>{formatMoney(resortFeeAmt, currency)}</strong>
            </div>
          )}

          {cityTaxAmt > 0 && (
            <div className="portal-breakdown__row">
              <div>
                City Tax ({breakdown?.cityTax?.units ?? nights} units @{' '}
                {formatMoney(breakdown?.cityTax?.rate ?? 0, currency)})
                <small>
                  Basis: {BASIS_LABELS[breakdown?.cityTax?.basis] || 'per guest/night'}
                  {breakdown?.cityTax?.exemptChildren ? ' (children exempt)' : ''} ·{' '}
                  {breakdown?.cityTax?.taxable ? 'Taxable' : 'Tax-exempt'}
                </small>
              </div>
              <strong>{formatMoney(cityTaxAmt, currency)}</strong>
            </div>
          )}

          {(Number(record.taxRate || 0) > 0 || taxAmt > 0) && !record.isCancellationInvoice && (
            <div className="portal-breakdown__row">
              <div>
                Standard Tax ({record.taxRate ?? breakdown?.standardTax?.effectiveRate ?? 0}%)
                {breakdown?.standardTax?.taxableBase !== undefined && (
                  <small>
                    Taxable base: {formatMoney(breakdown.standardTax.taxableBase, currency)}
                  </small>
                )}
              </div>
              <strong>{formatMoney(taxAmt, currency)}</strong>
            </div>
          )}

          {discountAmt > 0 && (
            <div className="portal-breakdown__row portal-breakdown__row--discount">
              <div>
                Discount
                <small>
                  {record.discountReason || 'Applied discount'}
                  {breakdown?.discountApplication === 'beforeServiceCharge'
                    ? ' · Applied before service charge'
                    : ''}
                  {breakdown?.discountTaxApplication === 'beforeTax'
                    ? ' · Applied before tax'
                    : ''}
                </small>
              </div>
              <strong>−{formatMoney(discountAmt, currency)}</strong>
            </div>
          )}

          <div className="portal-breakdown__row portal-breakdown__row--total">
            <span>Final Total</span>
            <span>{formatMoney(totalAmt, currency)}</span>
          </div>

          <div className="portal-breakdown__row">
            <span>Amount Paid (Net)</span>
            <strong>{formatMoney(paidAmt, currency)}</strong>
          </div>

          <div className="portal-breakdown__row">
            <span>Balance Due</span>
            <strong>{formatMoney(balanceAmt, currency)}</strong>
          </div>

          {creditAmt > 0 && (
            <div className="portal-breakdown__row">
              <div>
                Refundable Deposit Credit
                <small>Excess deposit retained pending manual refund review</small>
              </div>
              <strong>{formatMoney(creditAmt, currency)}</strong>
            </div>
          )}
        </div>

        {record.cancellationSummary && (
          <div className="portal-breakdown__note">
            <strong>Cancellation Evaluation:</strong>{' '}
            {record.cancellationSummary.withinFreeWindow
              ? `Cancelled within free cancellation window (${record.cancellationSummary.freeCancellationHours}h prior to check-in). Fee: ${formatMoney(0, currency)}.`
              : `Cancelled after ${record.cancellationSummary.freeCancellationHours}h deadline. Fee (${record.cancellationSummary.percentage}% of ${
                  BASIS_LABELS[record.cancellationSummary.basis] || record.cancellationSummary.basis
                }): ${formatMoney(record.cancellationSummary.feeAmount, currency)}. Applied deposit: ${formatMoney(
                  record.cancellationSummary.appliedDeposit,
                  currency
                )}. Balance due: ${formatMoney(record.cancellationSummary.remainingDue, currency)}.`}
          </div>
        )}

        {policy?.cancellationFee && !record.cancellationSummary && (
          <div className="portal-breakdown__note">
            <strong>Saved Cancellation Policy:</strong> Free cancellation up to{' '}
            {policy.cancellationFee.freeCancellationHours}h before check-in.{' '}
            {policy.cancellationFee.enabled && policy.cancellationFee.percentage > 0
              ? `Late cancellation fee: ${policy.cancellationFee.percentage}% of ${
                  BASIS_LABELS[policy.cancellationFee.basis] || policy.cancellationFee.basis
                }.`
              : 'No percentage cancellation fee configured.'}
          </div>
        )}

        {Array.isArray(record.repricingHistory) && record.repricingHistory.length > 0 && (
          <div className="portal-breakdown__note">
            <strong>Repricing Audit History ({record.repricingHistory.length}):</strong>
            {record.repricingHistory.map((entry, idx) => (
              <div key={idx}>
                {new Date(entry.repricedAt).toLocaleString()} — {entry.repricedByName || 'Staff'}:{' '}
                {formatMoney(entry.previousTotal, currency)} →{' '}
                {formatMoney(entry.newTotal, currency)} ({entry.reason})
              </div>
            ))}
          </div>
        )}

        {canReprice && onReprice && (
          <form
            className="portal-create-form mb-0"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!repriceReason.trim() || repriceReason.trim().length < 5) return;
              await onReprice(record, {
                reason: repriceReason.trim(),
                useCurrentRoomRate: useCurrentRate,
              });
              setRepriceReason('');
            }}
          >
            <div className="portal-create-form__heading">
              <strong>Explicit Audited Repricing</strong>
              <span>Recalculates this booking using the hotel’s current Pricing &amp; Tax Policy.</span>
            </div>
            <div className="portal-form-grid">
              <label style={{ gridColumn: 'span 2' }}>
                Audit reason (min 5 characters)
                <input
                  required
                  minLength={5}
                  placeholder="e.g., Guest requested current property seasonal policy"
                  value={repriceReason}
                  onChange={(e) => setRepriceReason(e.target.value)}
                />
              </label>
              <label className="portal-toggle">
                <input
                  type="checkbox"
                  checked={useCurrentRate}
                  onChange={(e) => setUseCurrentRate(e.target.checked)}
                />
                Also refresh nightly room rate
              </label>
            </div>
            <div className="portal-form-actions">
              <Button type="submit" size="sm" loading={busy}>
                Apply current policy (audited)
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};

export default PricingBreakdownModal;
