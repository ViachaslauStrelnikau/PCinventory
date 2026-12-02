export function inventoryNumberKey(value) {
  const normalized = value.trim().replace(/[A-ZА-ЯЁІЎ]/g, letter => letter.toLowerCase());
  return normalized ? 'n-' + normalized.replaceAll('%', '%25').replaceAll('/', '%2f') : '';
}

export function inventoryNumberOwners(cards) {
  const owners = new Map();
  for (const { number, kind, id } of cards) {
    const key = inventoryNumberKey(number);
    if (!key) continue;
    const entries = owners.get(key) ?? [];
    entries.push({ kind, id });
    owners.set(key, entries);
  }
  return owners;
}
