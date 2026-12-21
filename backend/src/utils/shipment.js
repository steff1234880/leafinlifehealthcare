export const DEFAULT_COURIER = 'Delhivery';

const MISSING_AWB = 'Enter the AWB / tracking number before marking this order as Shipped';

/** Today's date in India as YYYY-MM-DD */
const todayInIndia = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/**
 * Checks the courier details sent with a "Shipped" update. An order can only be
 * shipped with an AWB number; one saved earlier on the same order also counts.
 * Returns { value } to save, or { error } with the message for the admin.
 */
export function readShipment(input, saved) {
  if (!input) {
    if (!saved?.awbNumber) return { error: MISSING_AWB };
    return {
      value: { courierName: saved.courierName, awbNumber: saved.awbNumber, shippedAt: saved.shippedAt },
    };
  }

  // Numbers copied from a label often contain spaces
  const awbNumber = String(input.awbNumber ?? '').replace(/\s+/g, '').toUpperCase();
  if (!awbNumber) return { error: MISSING_AWB };
  if (!/^[A-Z0-9-]{5,40}$/.test(awbNumber)) {
    return { error: 'The AWB / tracking number can only contain 5 to 40 letters, numbers and hyphens' };
  }

  const courierName = String(input.courierName ?? '').trim() || DEFAULT_COURIER;
  if (courierName.length > 60) return { error: 'The courier name is too long' };

  const shippingDate = String(input.shippingDate || todayInIndia());
  const shippedAt = new Date(`${shippingDate}T00:00:00.000Z`);
  // The last check refuses dates that do not exist, such as 31 February
  if (Number.isNaN(shippedAt.getTime()) || shippedAt.toISOString().slice(0, 10) !== shippingDate) {
    return { error: 'Enter a valid shipping date' };
  }
  if (shippingDate > todayInIndia()) return { error: 'The shipping date cannot be in the future' };

  return { value: { courierName, awbNumber, shippedAt } };
}
