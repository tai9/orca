import { app } from 'electron'

// Fork builds (tai9/orca) must never pull official releases: they would replace the fork's features.
export function canSelfUpdate(): boolean {
  const forkBuild = typeof ORCA_FORK_BUILD === 'boolean' && ORCA_FORK_BUILD
  return app.isPackaged && !forkBuild
}
