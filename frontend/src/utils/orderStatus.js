/**
 * Payment status as shown to people. The database stores a received payment as
 * "Completed"; showing that word next to the order status is misleading.
 */
export function getPaymentStatusLabel(order) {
  const status = order?.paymentStatus || order?.paymentDetails?.status;
  // Never assume that an order without a status was paid
  if (!status) return 'Pending';
  return /^(completed|paid)$/i.test(status) ? 'Paid' : status;
}
