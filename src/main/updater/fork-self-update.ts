import { app } from 'electron'

// Fork builds (tai9/orca) must never pull official releases: they would replace the fork's features.
export function canSelfUpdate(): boolean {
  return app.isPackaged && !isForkBuild()
}

/** A packaged fork build: its updates come from the fork's main instead. */
export function isForkBuild(): boolean {
  return app.isPackaged && typeof ORCA_FORK_BUILD === 'boolean' && ORCA_FORK_BUILD
}
