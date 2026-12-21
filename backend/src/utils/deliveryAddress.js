// The address fields every new order needs, with the message shown when one is missing
const REQUIRED_FIELDS = [
  ['address', 'Enter your living place / house name'],
  ['postOffice', 'Enter your post office'],
  ['district', 'Enter your district'],
  ['pincode', 'Enter your PIN code'],
];

/** Returns why a delivery address cannot be used for a new order, or '' when it can */
export function getAddressError(address) {
  const text = (field) => String(address?.[field] ?? '').trim();

  for (const [field, message] of REQUIRED_FIELDS) {
    if (!text(field)) return message;
  }
  if (!/[\p{L}\d]/u.test(text('address'))) return 'Enter a valid living place / house name';
  if (!/\p{L}/u.test(text('postOffice'))) return 'Enter a valid post office name';
  if (!/\p{L}/u.test(text('district'))) return 'Enter a valid district name';
  if (!/^\d{6}$/.test(text('pincode'))) return 'Enter a valid 6-digit PIN code';
  return '';
}
