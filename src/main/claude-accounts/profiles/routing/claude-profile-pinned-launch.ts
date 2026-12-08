import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  CLAUDE_ACCOUNT_PIN_SYSTEM,
  CLAUDE_INJECTED_CONFIG_DIR_ENV,
  CLAUDE_PROFILE_POINTER_ENV,
  CLAUDE_USER_CONFIG_DIR_ENV,
  isClaudeAccountPin
} from '../../../../shared/agent-accounts/claude/claude-profile-routing'
import { writeFileAtomically } from '../../../filesystem/atomic-file-publication'
import { readUserClaudeConfigDirAsSet, type ClaudeProfileDescriptor } from '../claude-profile-paths'
import type { ClaudeEnvPatch } from '../../runtime-auth/environment'
import type { ClaudeRuntimeAuthPreparation } from '../../runtime-auth/runtime-auth-types'
import { prepareClaudeProfileForLaunch } from './claude-profile-launch-preparation'
import type { ClaudeProfileRouter } from './claude-profile-router'

/** The profile a pinned launch runs: null is System default, undefined an unknown pin. */
export function pinnedClaudeProfile(
  router: ClaudeProfileRouter,
  pin: string
): ClaudeProfileDescriptor | null | undefined {
  if (pin === CLAUDE_ACCOUNT_PIN_SYSTEM) {
    return null
  }
  if (!isClaudeAccountPin(pin) || !router.savedAccount(pin)) {
    return undefined
  }
  return router.coveredBySystemDefault(pin) ? null : router.describe(pin)
}

/** A pinned pane reads its own pointer, so switching the selection never moves it. */
export function pinnedClaudeTerminalEnv(
  router: ClaudeProfileRouter,
  pin: string
): ClaudeEnvPatch | null {
  const profile = pinnedClaudeProfile(router, pin)
  if (profile === undefined) {
    return null
  }
  const pointer = join(router.args.dataRoot, 'claude-profiles', 'pinned', pin)
  const home = profile?.home ?? ''
  if (!existsSync(pointer) || readFileSync(pointer, 'utf8') !== home) {
    mkdirSync(dirname(pointer), { recursive: true, mode: 0o700 })
    writeFileAtomically(pointer, home, { mode: 0o600 })
  }
  if (profile) {
    router.setUpInBackground(profile)
  }
  const userConfigDir = readUserClaudeConfigDirAsSet(router.env)
  return {
    [CLAUDE_PROFILE_POINTER_ENV]: pointer,
    ...(userConfigDir ? { [CLAUDE_USER_CONFIG_DIR_ENV]: userConfigDir } : {}),
    ...(home ? { CLAUDE_CONFIG_DIR: home, [CLAUDE_INJECTED_CONFIG_DIR_ENV]: home } : {})
  }
}

/** Like the router's prepareLaunch, for a pinned account; null for an unknown pin. */
export async function preparePinnedClaudeLaunch(
  router: ClaudeProfileRouter,
  pin: string
): Promise<ClaudeRuntimeAuthPreparation | null> {
  const profile = pinnedClaudeProfile(router, pin)
  if (profile === undefined) {
    return null
  }
  await (profile
    ? prepareClaudeProfileForLaunch(
        profile,
        (value) => router.setUp(value),
        router.args.refreshWaitMs
      )
    : router.envReady)
  const envPatch = pinnedClaudeTerminalEnv(router, pin)
  if (!envPatch) {
    return null
  }
  return {
    configDir: profile?.home ?? router.systemDefaultHome(),
    runtime: 'host',
    wslDistro: null,
    wslLinuxConfigDir: null,
    envPatch,
    provenance: profile ? `profile:${profile.accountId}` : 'system',
    readingAccount: { accountId: profile?.accountId ?? null, runtime: 'host', wslDistro: null }
  }
}
