// Entries plus an index from owner key ("plugin:blog", "core") to the keys it
// owns. Removal always names an owner, so the index avoids scanning every entry.
export class AddonKeyedMap<V> {
  private entries = new Map<string, V>();
  private keysByOwner = new Map<string, string[]>();

  set(owner: string, key: string, value: V): void {
    // A key moving between owners must leave the old owner's index.
    const previous = this.entries.get(key);
    if (previous !== undefined) this.forgetKey(key);

    this.entries.set(key, value);
    const keys = this.keysByOwner.get(owner);
    if (keys) keys.push(key);
    else this.keysByOwner.set(owner, [key]);
  }

  get(key: string): V | undefined {
    return this.entries.get(key);
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  values(): V[] {
    return [...this.entries.values()];
  }

  // One entry, leaving the rest alone. deleteAddon drops a whole
  // owner; this is for a registry where a single key is replaced or retired.
  delete(key: string): boolean {
    if (!this.entries.has(key)) return false;

    this.forgetKey(key);
    this.entries.delete(key);
    return true;
  }

  // Drops one owner's entries without touching anyone else.
  deleteAddon(owner: string): void {
    const keys = this.keysByOwner.get(owner);
    if (!keys) return;
    for (const key of keys) this.entries.delete(key);
    this.keysByOwner.delete(owner);
  }

  hasAddon(owner: string): boolean {
    return this.keysByOwner.has(owner);
  }

  keysFor(owner: string): string[] {
    return [...(this.keysByOwner.get(owner) ?? [])];
  }

  valuesFor(owner: string): V[] {
    return this.keysFor(owner)
      .map((key) => this.entries.get(key))
      .filter((value): value is V => value !== undefined);
  }

  // Removes a key from whichever owner's index holds it. Only reached when set()
  // overwrites an existing key.
  private forgetKey(key: string): void {
    for (const [owner, keys] of this.keysByOwner) {
      const at = keys.indexOf(key);
      if (at === -1) continue;
      keys.splice(at, 1);
      if (keys.length === 0) this.keysByOwner.delete(owner);
      return;
    }
  }
}
