const wholeRupees = new Intl.NumberFormat("en-PK", {
  maximumFractionDigits: 0,
});

const fractionalRupees = new Intl.NumberFormat("en-PK", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatPkr(priceMinor: number): string {
  const formatter = priceMinor % 100 === 0 ? wholeRupees : fractionalRupees;
  return `PKR ${formatter.format(priceMinor / 100)}`;
}
