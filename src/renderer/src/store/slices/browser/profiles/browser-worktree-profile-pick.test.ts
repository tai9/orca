import { describe, expect, it, vi } from 'vitest'
import type { AppState } from '../../../types'
import {
  getWorktreeBrowserProfilePick,
  rememberBrowserTabProfilePick
} from './browser-worktree-profile-pick'

type PickState = Pick<
  AppState,
  'settings' | 'updateSettings' | 'browserTabsByWorktree' | 'browserSessionProfilesByHostId'
>

function makeState(): { get: () => PickState } {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the helpers read only these fields.
  let state = {
    settings: {},
    browserSessionProfilesByHostId: {
      local: [
        { id: 'default', label: 'Default' },
        { id: 'kaira', label: 'Kaira' }
      ]
    },
    browserTabsByWorktree: { 'repo::/wt': [{ id: 'tab-1', worktreeId: 'repo::/wt' }] }
  } as unknown as PickState
  const updateSettings = vi.fn(async (updates: Partial<NonNullable<PickState['settings']>>) => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: merges a partial settings update for the test.
    state = { ...state, settings: { ...state.settings, ...updates } } as PickState
  })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: vi.fn stands in for the store action.
  state.updateSettings = updateSettings as unknown as PickState['updateSettings']
  return { get: () => state }
}

describe('worktree browser profile pick', () => {
  it('lets a tab-menu switch decide later tabs in the same workspace', async () => {
    const { get } = makeState()
    expect(getWorktreeBrowserProfilePick(get(), 'repo::/wt', 'local')).toBeUndefined()

    await rememberBrowserTabProfilePick(get, 'tab-1', 'kaira')
    expect(getWorktreeBrowserProfilePick(get(), 'repo::/wt', 'local')).toBe('kaira')
    expect(getWorktreeBrowserProfilePick(get(), 'repo::/wt', 'ssh:box')).toBe('kaira')
    expect(getWorktreeBrowserProfilePick(get(), 'repo::/other', 'local')).toBeUndefined()
    expect(getWorktreeBrowserProfilePick(get(), 'repo::/wt', 'runtime:env')).toBeUndefined()

    await rememberBrowserTabProfilePick(get, 'tab-1', null)
    expect(getWorktreeBrowserProfilePick(get(), 'repo::/wt', 'local')).toBeNull()
  })

  it('ignores a pick whose profile was deleted', async () => {
    const { get } = makeState()
    await rememberBrowserTabProfilePick(get, 'tab-1', 'gone')
    expect(getWorktreeBrowserProfilePick(get(), 'repo::/wt', 'local')).toBeUndefined()
  })
})
