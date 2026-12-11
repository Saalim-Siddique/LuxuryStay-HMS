import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiPrinter, FiX } from 'react-icons/fi';
import Button from '../../components/common/Button';
import { formatBrandAddress } from '../../context/BrandContext';
import { cleanLabel, formatMoney } from './portalConfig';

const formatPrintAddress = (addr = {}) =>
  [addr?.street, addr?.city, addr?.state, addr?.postalCode, addr?.country]
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .join(', ');

/**
 * PrintableDocument – Dedicated in-DOM print & PDF sheet rendered via React Portal
 * so @media print hides all navigation, sidebars, and unrelated dashboard UI.
 */
const PrintableDocument = ({ doc, brand, onClose }) => {
  const [fallbackTimestamp] = useState(() => new Date().toISOString());

  useEffect(() => {
    if (!doc) return undefined;
    let timer = null;
    const raf = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        window.print();
      }, 90);
    });
    return () => {
      window.cancelAnimationFrame(raf);
      if (timer) window.clearTimeout(timer);
    };
  }, [doc]);

  useEffect(() => {
    if (!doc) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [doc, onClose]);

  if (!doc) return null;

  const isInvoice = doc.kind === 'invoice';
  const payload = doc.payload || {};
  const record = isInvoice ? payload.invoice || payload : payload.payment || payload;
  const hotel = payload.hotel || record.hotelSnapshot || record.hotel || {};
  const guest = payload.guest || record.guestSnapshot || record.guest || {};
  const booking = payload.booking || record.bookingSnapshot || record.booking || {};
  const invoiceMeta = payload.invoice || record.invoice || {};
  const currency = record.currency || hotel.currency || 'PKR';

  const brandName = brand?.brandName || 'LuxuryStay Hospitality';
  const hotelName = hotel?.name || brandName;
  const hotelAddress = formatPrintAddress(hotel?.address);
  const brandAddress = formatBrandAddress(brand?.supportAddress);

  return createPortal(
    <div className="ls-print-root" role="dialog" aria-modal="true" aria-label={isInvoice ? 'Printable Invoice' : 'Printable Payment Receipt'}>
      <div className="ls-print-toolbar no-print">
        <div>
          <strong>{isInvoice ? `Invoice ${record.invoiceNumber || ''}` : `Payment Receipt ${record.referenceNumber || ''}`}</strong>
          <span className="portal-muted ms-2">Ready to print or save as PDF</span>
        </div>
        <div className="d-flex gap-2">
          <Button type="button" size="sm" onClick={() => window.print()}>
            <FiPrinter size={14} aria-hidden="true" />
            <span>Print / Save PDF</span>
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={onClose}>
            <FiX size={14} aria-hidden="true" />
            <span>Close</span>
          </Button>
        </div>
      </div>

      <article className="ls-print-sheet">
        <header className="ls-print-header">
          <div>
            <div className="ls-print-brand">{brandName}</div>
            <h1 className="ls-print-hotel">{hotelName}</h1>
            <div className="ls-print-contact">
              {hotelAddress && <div>{hotelAddress}</div>}
              {(hotel?.phone || hotel?.email) && (
                <div>{[hotel?.phone, hotel?.email].filter(Boolean).join(' · ')}</div>
              )}
            </div>
          </div>
          <div className="ls-print-doc-meta">
            <div className="ls-print-doc-type">
              {isInvoice
                ? record.isCancellationInvoice
                  ? 'Cancellation Fee Invoice'
                  : 'Guest Folio Invoice'
                : 'Payment Receipt'}
            </div>
            <div className="ls-print-doc-num">
              {isInvoice
                ? record.invoiceNumber || '—'
                : record.referenceNumber || record.transactionId || '—'}
            </div>
            <div>
              <strong>Status:</strong> {cleanLabel(record.status)}
            </div>
            <div>
              <strong>{isInvoice ? 'Issued:' : 'Paid:'}</strong>{' '}
              {isInvoice
                ? record.issuedAt || record.createdAt
                  ? new Date(record.issuedAt || record.createdAt).toLocaleDateString()
                  : '—'
                : record.paidAt || record.createdAt
                  ? new Date(record.paidAt || record.createdAt).toLocaleString()
                  : '—'}
            </div>
          </div>
        </header>

        <section className="ls-print-parties">
          <div>
            <div className="ls-print-section-label">Billed / Guest Details</div>
            <div><strong>{guest.fullName || `${guest.firstName || ''} ${guest.lastName || ''}`.trim() || 'Guest'}</strong></div>
            {guest.email && <div>{guest.email}</div>}
            {guest.phone && <div>{guest.phone}</div>}
          </div>
          <div>
            <div className="ls-print-section-label">Stay &amp; Reference Details</div>
            <div><strong>Reservation:</strong> {booking.bookingNumber || '—'}</div>
            {booking.roomNumber && <div><strong>Room:</strong> {booking.roomNumber}{booking.roomTypeName ? ` · ${booking.roomTypeName}` : ''}</div>}
            {(booking.checkInDate || booking.checkOutDate) && (
              <div>
                <strong>Stay:</strong>{' '}
                {booking.checkInDate ? new Date(booking.checkInDate).toLocaleDateString() : '—'} –{' '}
                {booking.checkOutDate ? new Date(booking.checkOutDate).toLocaleDateString() : '—'}
              </div>
            )}
            {!isInvoice && invoiceMeta?.invoiceNumber && (
              <div><strong>Invoice:</strong> {invoiceMeta.invoiceNumber}</div>
            )}
          </div>
        </section>

        {isInvoice ? (
          <>
            <table className="ls-print-table">
              <thead>
                <tr>
                  <th>Description</th>
                  <th>Category</th>
                  <th className="text-end">Qty</th>
                  <th className="text-end">Unit Price</th>
                  <th className="text-end">Total</th>
                </tr>
              </thead>
              <tbody>
                {(payload.lineItems || record.lineItems || []).map((line, idx) => (
                  <tr key={`${line.description}-${idx}`}>
                    <td>
                      <div>{line.description}</div>
                      {line.notes && <div className="ls-print-note">{line.notes}</div>}
                    </td>
                    <td>{cleanLabel(line.category)}</td>
                    <td className="text-end">{line.quantity}</td>
                    <td className="text-end">{formatMoney(line.unitPrice, currency)}</td>
                    <td className="text-end">{formatMoney(line.total, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="ls-print-summary">
              <div>
                <span>Room &amp; Services Subtotal</span>
                <strong>{formatMoney(record.subtotal, currency)}</strong>
              </div>
              {Number(record.serviceChargeAmount || 0) > 0 && (
                <div>
                  <span>Service Charge</span>
                  <strong>{formatMoney(record.serviceChargeAmount, currency)}</strong>
                </div>
              )}
              {Number(record.resortFeeAmount || 0) > 0 && (
                <div>
                  <span>Resort Fee</span>
                  <strong>{formatMoney(record.resortFeeAmount, currency)}</strong>
                </div>
              )}
              {Number(record.cityTaxAmount || 0) > 0 && (
                <div>
                  <span>City Tax</span>
                  <strong>{formatMoney(record.cityTaxAmount, currency)}</strong>
                </div>
              )}
              {(Number(record.taxAmount || 0) > 0 || Number(record.taxRate || 0) > 0) && (
                <div>
                  <span>Standard Tax ({record.taxRate ?? 0}%)</span>
                  <strong>{formatMoney(record.taxAmount, currency)}</strong>
                </div>
              )}
              {Number(record.discountAmount || 0) > 0 && (
                <div>
                  <span>Discount{record.discountReason ? ` (${record.discountReason})` : ''}</span>
                  <strong>−{formatMoney(record.discountAmount, currency)}</strong>
                </div>
              )}
              {Number(record.refundableCredit || 0) > 0 && (
                <div>
                  <span>Refundable Deposit Credit</span>
                  <strong>{formatMoney(record.refundableCredit, currency)}</strong>
                </div>
              )}
              <div className="ls-print-summary__total">
                <span>Final Total</span>
                <span>{formatMoney(record.totalAmount, currency)}</span>
              </div>
              <div>
                <span>Amount Paid (Net)</span>
                <strong>{formatMoney(record.amountPaid, currency)}</strong>
              </div>
              <div>
                <span>Balance Due</span>
                <strong>{formatMoney(record.balanceDue, currency)}</strong>
              </div>
            </div>

            {Array.isArray(payload.payments) && payload.payments.length > 0 && (
              <div className="ls-print-subtable-wrap">
                <div className="ls-print-section-label mb-1">Recorded Payments</div>
                <table className="ls-print-table ls-print-table--compact">
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Method</th>
                      <th>Status</th>
                      <th>Date</th>
                      <th className="text-end">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payload.payments.map((p) => (
                      <tr key={p.id || p.referenceNumber}>
                        <td>{p.referenceNumber || '—'}</td>
                        <td>{cleanLabel(p.method)}</td>
                        <td>{cleanLabel(p.status)}</td>
                        <td>{p.paidAt ? new Date(p.paidAt).toLocaleDateString() : '—'}</td>
                        <td className="text-end">{formatMoney(p.amount, p.currency || currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          <>
            <table className="ls-print-table">
              <tbody>
                <tr>
                  <th>Receipt Reference</th>
                  <td>{record.referenceNumber || '—'}</td>
                </tr>
                {record.transactionId && (
                  <tr>
                    <th>Transaction Reference</th>
                    <td>{record.transactionId}</td>
                  </tr>
                )}
                <tr>
                  <th>Payment Method</th>
                  <td>{cleanLabel(record.method || record.paymentMethod)}</td>
                </tr>
                <tr>
                  <th>Payment Status</th>
                  <td>{cleanLabel(record.status)}</td>
                </tr>
                <tr>
                  <th>Payment Date</th>
                  <td>{record.paidAt || record.createdAt ? new Date(record.paidAt || record.createdAt).toLocaleString() : '—'}</td>
                </tr>
                {record.processedByName && (
                  <tr>
                    <th>Processed By</th>
                    <td>{record.processedByName}</td>
                  </tr>
                )}
                {record.notes && (
                  <tr>
                    <th>Notes</th>
                    <td>{record.notes}</td>
                  </tr>
                )}
              </tbody>
            </table>

            <div className="ls-print-summary">
              <div>
                <span>Gross Payment Amount</span>
                <strong>{formatMoney(record.amount ?? 0, currency)}</strong>
              </div>
              {Number(record.refundedAmount || 0) > 0 && (
                <div>
                  <span>Refunded Amount</span>
                  <strong>−{formatMoney(record.refundedAmount, currency)}</strong>
                </div>
              )}
              <div className="ls-print-summary__total">
                <span>Net Payment Received</span>
                <span>{formatMoney(record.netAmount ?? record.amount ?? 0, currency)}</span>
              </div>
            </div>

            {Array.isArray(record.refundHistory) && record.refundHistory.length > 0 && (
              <div className="ls-print-subtable-wrap">
                <div className="ls-print-section-label mb-1">Refund History</div>
                <table className="ls-print-table ls-print-table--compact">
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Reason</th>
                      <th>Date</th>
                      <th className="text-end">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {record.refundHistory.map((rf, idx) => (
                      <tr key={rf.id || `${rf.referenceNumber}-${idx}`}>
                        <td>{rf.referenceNumber || '—'}</td>
                        <td>{rf.reason || '—'}</td>
                        <td>{rf.refundedAt ? new Date(rf.refundedAt).toLocaleDateString() : '—'}</td>
                        <td className="text-end">{formatMoney(rf.amount, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        <footer className="ls-print-footer">
          <div>
            <strong>{brandName}</strong>
            {(brand?.supportEmail || brand?.supportPhone || brandAddress) && (
              <span>
                {' · '}
                {[brand?.supportPhone, brand?.supportEmail, brandAddress].filter(Boolean).join(' · ')}
              </span>
            )}
          </div>
          <div>Generated {new Date(payload.generatedAt || fallbackTimestamp).toLocaleString()}</div>
        </footer>
      </article>
    </div>,
    document.body
  );
};

export default PrintableDocument;
