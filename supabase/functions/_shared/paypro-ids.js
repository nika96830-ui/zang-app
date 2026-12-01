// Numeric PayPro Global order and product IDs must be exact, positive, safe decimal integers.
// Keep the value as a string until it has been validated.
export function isValidPayProId(value) {
  return typeof value === 'string' && /^[0-9]+$/.test(value) &&
    Number.isSafeInteger(Number(value)) && Number(value) > 0;
}
