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
