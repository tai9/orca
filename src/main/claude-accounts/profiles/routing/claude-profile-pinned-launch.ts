import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import {
  CLAUDE_ACCOUNT_PIN_ENV,
  CLAUDE_ACCOUNT_PIN_SYSTEM,
  CLAUDE_FOLDER_PIN_PREFIX,
  CLAUDE_INJECTED_CONFIG_DIR_ENV,
  CLAUDE_PROFILE_POINTER_ENV,
  CLAUDE_USER_CONFIG_DIR_ENV,
  isClaudeAccountPin
} from '#shared/agent-accounts/claude/claude-profile-routing'
import { readUserClaudeConfigDirAsSet, type ClaudeProfileDescriptor } from '../claude-profile-paths'
import {
  claudeStateFileAsync,
  readClaudeFolderLoginAsync
} from '../../sign-in/claude-account-folder'
import { isClaudeFolderLoginForAccount } from '../../selection/observed-claude-managed-login'
import type { ClaudeEnvPatch } from '../../runtime-auth/environment'
import type { ClaudeRuntimeAuthPreparation } from '../../runtime-auth/runtime-auth-types'
import type { ClaudeAccountSelectionTarget } from '../../selection/runtime-selection'
import {
  getClaudeObservedConfigDirs,
  getClaudeProfileRouter
} from './claude-profile-installed-router'
import { claudeConfigFolderKey } from '#shared/agent-accounts/claude/claude-pane-account-folder'
import { isLegacyAgentSessionAccountHome } from '#shared/agent-session/lifecycle/accounts/agent-session-account-home'
import type { AgentSessionRecord } from '#shared/agent-session/lifecycle/agent-session-record'
import type { ClaudeProfileRouter } from './claude-profile-router'

/** The folder a `folder:` pin names, while it is still one only the user's own launches use. */
export function pinnedClaudeFolder(router: ClaudeProfileRouter, pin: string): string | null {
  if (!pin.startsWith(CLAUDE_FOLDER_PIN_PREFIX)) {
    return null
  }
  const folder = pin.slice(CLAUDE_FOLDER_PIN_PREFIX.length)
  const isFolder = (other: string) => claudeConfigFolderKey(other) === claudeConfigFolderKey(folder)
  return (getClaudeObservedConfigDirs()?.list() ?? []).some(isFolder) &&
    ![router.systemDefaultHome(), join(router.userHome, '.claude'), ...router.accountHomes()].some(
      isFolder
    )
    ? folder
    : null
}

/** What a chat always runs on: its chosen account, or the user's own folder its conversation lives in. */
export function claudeChatPin(
  record: Pick<AgentSessionRecord, 'provider' | 'location' | 'accountHome' | 'claudeAccountPin'>
): string | undefined {
  const router = getClaudeProfileRouter()
  if (
    record.claudeAccountPin ||
    !router ||
    record.provider !== 'claude' ||
    record.location.wslDistro !== null ||
    !isLegacyAgentSessionAccountHome(record.accountHome)
  ) {
    return record.claudeAccountPin
  }
  const pin = `${CLAUDE_FOLDER_PIN_PREFIX}${record.accountHome.path}`
  return pinnedClaudeFolder(router, pin) ? pin : undefined
}

/** The saved account a `folder:` pin's own login belongs to, so the chat can show that account's icon. */
export async function pinnedFolderAccountId(
  pin: string | null | undefined
): Promise<string | undefined> {
  const router = getClaudeProfileRouter()
  const folder = router && pin ? pinnedClaudeFolder(router, pin) : null
  if (!router || !folder) {
    return undefined
  }
  const login = await readClaudeFolderLoginAsync(
    await claudeStateFileAsync(folder, router.userHome)
  )
  const accounts = router.savedAccounts()
  return login
    ? accounts.find((account) => isClaudeFolderLoginForAccount(accounts, account, login))?.id
    : undefined
}

export function isPinnedClaudeChat(record: AgentSessionRecord | null | undefined): boolean {
  return Boolean(record && claudeChatPin(record))
}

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

async function publishPointer(pointer: string, home: string): Promise<void> {
  if ((await readFile(pointer, 'utf8').catch(() => null)) === home) {
    return
  }
  await mkdir(dirname(pointer), { recursive: true, mode: 0o700 })
  const staged = `${pointer}.${randomUUID()}.tmp`
  await writeFile(staged, home, { mode: 0o600 })
  await rename(staged, pointer)
}

/** A pinned pane reads its own pointer, so switching the selection never moves it. */
export async function pinnedClaudeTerminalEnv(
  router: ClaudeProfileRouter,
  pin: string
): Promise<ClaudeEnvPatch | null> {
  const profile = pinnedClaudeProfile(router, pin)
  if (profile === undefined) {
    return null
  }
  const pointer = join(router.args.dataRoot, 'claude-profiles', 'pinned', pin)
  const home = profile?.home ?? ''
  await publishPointer(pointer, home)
  if (profile) {
    router.setup.setUpInBackground(profile)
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
  const folder = pinnedClaudeFolder(router, pin)
  if (folder) {
    return {
      configDir: folder,
      runtime: 'host',
      wslDistro: null,
      wslLinuxConfigDir: null,
      envPatch: { CLAUDE_CONFIG_DIR: folder },
      provenance: 'system'
    }
  }
  const profile = pinnedClaudeProfile(router, pin)
  if (profile === undefined) {
    return null
  }
  await (profile ? router.prepareAccount(profile.accountId, 'launch') : router.envReady)
  const envPatch = await pinnedClaudeTerminalEnv(router, pin)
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

/** A pane pinned to an account reads that account's pointer instead of the selection's. */
export async function withPinnedClaudeTerminalEnv<Env extends Record<string, string> | undefined>(
  env: Env,
  target: ClaudeAccountSelectionTarget
): Promise<Env | Record<string, string>> {
  const pin = hostClaudeAccountPin(env, target)
  const router = getClaudeProfileRouter()
  const pinned = pin && router ? await pinnedClaudeTerminalEnv(router, pin) : null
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
  const router = getClaudeProfileRouter()
  return pin && router ? preparePinnedClaudeLaunch(router, pin) : null
}
