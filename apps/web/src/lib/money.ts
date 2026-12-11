// "85000.50" -> "KES 85,000.50". Done on the text itself: the amount is never turned into a JavaScript
// number, so there is no rounding to go wrong, whatever size it is.
export function formatKes(amount: string): string {
  const [whole = '0', fraction = ''] = amount.split('.')
  return `KES ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction.padEnd(2, '0')}`
}