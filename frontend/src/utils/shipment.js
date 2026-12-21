export const DEFAULT_COURIER = 'Delhivery';

/** Delhivery's tracking page for a shipment, or '' when another courier was used */
export function getTrackingUrl(shipment) {
  if (!shipment?.awbNumber || !/delhivery/i.test(shipment.courierName || '')) return '';
  return `https://www.delhivery.com/track-v2/package/${encodeURIComponent(shipment.awbNumber)}`;
}

/** The shipping date is a calendar day saved as midnight UTC, so it is also read in UTC */
export function formatShippingDate(shippedAt) {
  if (!shippedAt) return '';
  return new Date(shippedAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
