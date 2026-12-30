// The browser engine on a TV can be a few years old.
URL.canParse ??= (url, base) => { try { new URL(url, base); return true; } catch { return false; } };
Map.groupBy ??= (items, key) => {
  const out = new Map();
  let i = 0;
  for (const item of items) {
    const k = key(item, i++);
    const group = out.get(k);
    if (group) group.push(item); else out.set(k, [item]);
  }
  return out;
};
crypto.randomUUID ??= () => {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = b[6]! & 0x0f | 0x40;
  b[8] = b[8]! & 0x3f | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

// Chrome 92.
for (const List of [Array, String, Object.getPrototypeOf(Int8Array)] as { prototype: any }[]) {
  if (!List.prototype.at) Object.defineProperty(List.prototype, 'at', { configurable: true, writable: true, value(this: ArrayLike<unknown>, i: number) { i = Math.trunc(i) || 0; return this[i < 0 ? this.length + i : i]; } });
}
