const titlesBySlot = [
  'Co-founder & CEO',
  'Co-founder & COO',
  'Co-founder & Head of Marketplace and Growth',
  'Co-founder & CTO',
  'Co-founder & Head of Finance and Administration',
] as const;

export function administratorTitle(slot?: number | null): string {
  return (typeof slot === 'number' ? titlesBySlot[slot - 1] : undefined) ?? 'Administrator';
}
