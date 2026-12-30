/**
 * The last valid answer the current server gave about `alta-v1`. Kept per
 * server and across restarts: a failed check is judged against it.
 */
export abstract class AltaV1Store {
  /** `null` when this server never answered. */
  abstract get(): Promise<boolean | null>;
  abstract set(announced: boolean): Promise<void>;
}
