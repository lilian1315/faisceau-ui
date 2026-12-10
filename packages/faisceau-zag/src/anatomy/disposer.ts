export interface Disposer {
  readonly size: number
  add(dispose: (() => void) | undefined): void
  run(): void
}

/** Collects owned cleanup steps and runs all of them, even when one throws. */
export function createDisposer(): Disposer {
  const entries: (() => void)[] = []

  return {
    get size() {
      return entries.length
    },
    add(dispose) {
      if (dispose !== undefined) entries.push(dispose)
    },
    run() {
      const failures: unknown[] = []

      for (const dispose of entries.splice(0)) {
        try {
          dispose()
        } catch (error) {
          failures.push(error)
        }
      }

      if (failures.length > 0) throw failures[0]
    },
  }
}

/** Runs a cleanup path without letting its failure mask the original error. */
export function discardCleanup(cleanup: () => void): void {
  try {
    cleanup()
  } catch {
    return
  }
}
