import type { ExecutionHostId } from '../../execution-host/execution-host'

/** A profile picked from a tab's menu; profileId 'default' = Default. */
export type BrowserProfilePick = { hostId: ExecutionHostId; profileId: string }

export type BrowserProfilePickGlobalSettings = {
  /** Per workspace: the profile last picked in a tab's menu there, which later tabs in it open in. */
  browserProfilePickByWorktreeId?: Record<string, BrowserProfilePick>
}
