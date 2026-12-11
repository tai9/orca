import type { AppState } from '../../../types'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { getBrowserProfileHostId } from '../hosts/browser-host-state'
import { findWorkspace } from '../pages/browser-page-records'

/** The profile last picked in this workspace's tab menu (null = Default), or undefined when none applies. */
export function getWorktreeBrowserProfilePick(
  state: Pick<AppState, 'settings' | 'browserSessionProfilesByHostId'>,
  worktreeId: string,
  hostId: ExecutionHostId
): string | null | undefined {
  const pick = state.settings?.browserProfilePickByWorktreeId?.[worktreeId]
  const profileHostId = getBrowserProfileHostId(hostId)
  // Profile ids belong to one host's list, so a pick can't name a profile on another host.
  if (!pick || typeof pick.profileId !== 'string' || pick.hostId !== profileHostId) {
    return undefined
  }
  if (pick.profileId === 'default') {
    return null
  }
  const profiles = state.browserSessionProfilesByHostId[profileHostId]
  // A deleted pick would load nowhere, so it falls back; only a real listing (it always has Default) proves deletion.
  if (
    profiles?.some((profile) => profile.id === 'default') &&
    !profiles.some((profile) => profile.id === pick.profileId)
  ) {
    return undefined
  }
  return pick.profileId
}

let pickWrites: Promise<void> = Promise.resolve()

/** Remembers a tab-menu profile pick so later tabs in the same workspace open in it. */
export function rememberWorktreeBrowserProfilePick(
  getState: () => Pick<AppState, 'settings' | 'updateSettings'>,
  worktreeId: string,
  hostId: ExecutionHostId,
  profileId: string | null
): Promise<void> {
  // Why: each write replaces the whole map, so it reads the map only after the previous write lands.
  pickWrites = pickWrites
    .then(async () => {
      const state = getState()
      const picks = state.settings?.browserProfilePickByWorktreeId ?? {}
      const next = { hostId: getBrowserProfileHostId(hostId), profileId: profileId ?? 'default' }
      const current = picks[worktreeId]
      if (current?.hostId === next.hostId && current.profileId === next.profileId) {
        return
      }
      await state.updateSettings({
        browserProfilePickByWorktreeId: { ...picks, [worktreeId]: next }
      })
    })
    .catch(() => {})
  return pickWrites
}

/** A tab-menu switch on a page of this desktop (local or SSH) becomes its workspace's pick, so links opened there later land in it. */
export function rememberBrowserTabProfilePick(
  getState: () => Pick<AppState, 'settings' | 'updateSettings' | 'browserTabsByWorktree'>,
  browserTabId: string,
  profileId: string | null
): Promise<void> {
  const tab = findWorkspace(getState().browserTabsByWorktree, browserTabId)
  return tab
    ? rememberWorktreeBrowserProfilePick(getState, tab.worktreeId, 'local', profileId)
    : Promise.resolve()
}
