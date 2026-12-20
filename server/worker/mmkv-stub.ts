/**
 * Stands in for nitro-mmkv in the Worker bundle (aliased in wrangler.jsonc). src/lib/festivals.ts
 * imports the app's MMKV cache through src/state/storage.ts; on the server there is no device
 * storage, so every read misses and every write is dropped.
 */
export class MMKV {
  constructor(_opts?: { id: string }) {}
  getString(_key: string): string | undefined {
    return undefined
  }
  getNumber(_key: string): number | undefined {
    return undefined
  }
  getBoolean(_key: string): boolean | undefined {
    return undefined
  }
  contains(_key: string): boolean {
    return false
  }
  getAllKeys(): string[] {
    return []
  }
  set(_key: string, _value: unknown): void {}
  remove(_key: string): void {}
  clearAll(): void {}
}
