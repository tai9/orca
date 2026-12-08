import { join } from 'node:path'
import { isDirectory } from '../claude-profile-homes'
// Keep the router setup graph out of scan workers.
import type { ClaudeProfileRouter } from './claude-profile-router'
import type { ClaudeWslProfileRouter } from '../wsl/claude-profile-wsl-router'
import type { ClaudeAccountSelectionTarget } from '../../selection/runtime-selection'
import type { ClaudeObservedConfigDirs } from './claude-observed-config-dirs'
import type { ClaudeRuntimeAuthPreparation } from '../../runtime-auth/runtime-auth-types'
import { pinnedClaudeTerminalEnv, preparePinnedClaudeLaunch } from './claude-profile-pinned-launch'
import { CLAUDE_ACCOUNT_PIN_ENV } from '../../../../shared/agent-accounts/claude/claude-profile-routing'

let installed: ClaudeProfileRouter | undefined

/** Installed only in the desktop process. */
export function installClaudeProfileRouter(router: ClaudeProfileRouter | undefined): void {
  installed = router
}

export function getClaudeProfileRouter(): ClaudeProfileRouter | undefined {
  return installed
}

let installedObserved: ClaudeObservedConfigDirs | undefined

export function installClaudeObservedConfigDirs(dirs: ClaudeObservedConfigDirs | undefined): void {
  installedObserved = dirs
}

export function getClaudeObservedConfigDirs(): ClaudeObservedConfigDirs | undefined {
  return installedObserved
}

let installedWsl: ClaudeWslProfileRouter | undefined

export function installClaudeWslProfileRouter(router: ClaudeWslProfileRouter | undefined): void {
  installedWsl = router
}

export function getClaudeWslProfileRouter(): ClaudeWslProfileRouter | undefined {
  return installedWsl
}

export function withClaudeProfileTerminalEnv<Env extends Record<string, string> | undefined>(
  env: Env,
  target: ClaudeAccountSelectionTarget
): Env | Record<string, string> {
  const profileEnv = installed?.terminalEnv(target)
  return profileEnv ? { ...env, ...profileEnv } : env
}

/** A pane pinned to an account reads that account's pointer instead of the selection's. */
export async function withPinnedClaudeTerminalEnv<Env extends Record<string, string> | undefined>(
  env: Env,
  target: ClaudeAccountSelectionTarget
): Promise<Env | Record<string, string>> {
  const pin = hostClaudeAccountPin(env, target)
  const pinned = pin && installed ? await pinnedClaudeTerminalEnv(installed, pin) : null
  return pinned ? { ...env, ...pinned } : env
}

function hostClaudeAccountPin(
  env: Record<string, string> | undefined,
  target: ClaudeAccountSelectionTarget
): string | null {
  return target.runtime === 'wsl' ? null : env?.[CLAUDE_ACCOUNT_PIN_ENV]?.trim() || null
}

/** A pane pinned to an account prepares that account instead of the selection. */
export async function preparePinnedClaudeAuth(
  env: Record<string, string> | undefined,
  target: ClaudeAccountSelectionTarget
): Promise<ClaudeRuntimeAuthPreparation | null> {
  const pin = hostClaudeAccountPin(env, target)
  return pin && installed ? preparePinnedClaudeLaunch(installed, pin) : null
}

/** The user's CLAUDE_CONFIG_DIR from the login shell, folders Orca saw Claude use, and account homes. */
export function claudeProfileHistoryDirs(surface: 'projects' | 'transcripts'): string[] {
  const homes = [
    installed?.userConfigDir(),
    ...(installedObserved?.list() ?? []),
    ...(installed?.accountHomes() ?? [])
  ].filter((home): home is string => Boolean(home))
  const dirs = homes.map((home) => join(home, surface)).filter(isDirectory)
  return dirs.filter((dir, index) => dirs.indexOf(dir) === index)
}
