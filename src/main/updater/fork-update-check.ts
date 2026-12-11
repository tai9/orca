import { runProcess, spawnProcess } from '@orca/process-host'
import { access, mkdir, open } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { dialog, type BrowserWindow } from 'electron'
import type { UpdateStatus } from '../../shared/updater/update-status-types'

const MAX_LISTED_COMMITS = 10

export const FORK_UPDATE_SCRIPT = join(homedir(), 'orca-fork-update.sh')
export const FORK_UPDATE_LOG = join(homedir(), 'Library', 'Logs', 'orca-fork-update.log')

export type ForkUpdateCheck =
  | { kind: 'up-to-date' }
  | { kind: 'available'; count: number; commits: string[] }
  | { kind: 'error'; message: string }

type RunGit = (args: string[]) => Promise<string>

function gitIn(repoDir: string): RunGit {
  return async (args) => {
    const result = await runProcess({
      program: '/usr/bin/git',
      args: ['-C', repoDir, ...args],
      timeoutMs: 60_000,
      // Why: a credential prompt would hang the check; the fork's remote is public.
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
    })
    if (result.code !== 0) {
      const reason = result.timedOut ? 'timed out' : result.stderr.trim() || `exit ${result.code}`
      throw new Error(`git ${args[0]}: ${reason}`)
    }
    return result.stdout
  }
}

/** Commits on the fork's main (local or origin) that this build does not have. */
export async function checkForkUpdate(
  repoDir: string,
  buildCommit: string,
  runGit: RunGit = gitIn(repoDir)
): Promise<ForkUpdateCheck> {
  if (!repoDir || !buildCommit) {
    return { kind: 'error', message: 'This build does not know its source repo or commit.' }
  }
  try {
    await runGit(['fetch', '--quiet', 'origin', 'main'])
    // Both: local main is what the update script builds; origin/main has pushes from elsewhere.
    const out = await runGit(['log', '--format=%h %s', `^${buildCommit}`, 'HEAD', 'origin/main'])
    const commits = out.split('\n').filter((line) => line.trim().length > 0)
    return commits.length === 0
      ? { kind: 'up-to-date' }
      : { kind: 'available', count: commits.length, commits: commits.slice(0, MAX_LISTED_COMMITS) }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { kind: 'error', message: `Could not check ${repoDir}: ${message}` }
  }
}

/** Starts the update script on its own; it builds, quits Orca, installs and reopens it. */
export async function startForkUpdateScript(repoDir: string): Promise<void> {
  await mkdir(dirname(FORK_UPDATE_LOG), { recursive: true })
  const logFile = await open(FORK_UPDATE_LOG, 'a')
  try {
    // Why detached: the script quits Orca, so it must not be tied to this process.
    const child = spawnProcess({
      program: '/bin/zsh',
      args: [FORK_UPDATE_SCRIPT],
      cwd: repoDir,
      detached: true,
      stdio: ['ignore', logFile.fd, logFile.fd]
    })
    child.unref()
  } finally {
    // The child holds its own copy of the descriptor.
    await logFile.close()
  }
}

/** The fork's "Check for Updates": compares this build with the fork's main and offers the update script. */
export async function runForkUpdateCheckFromMenu(deps: {
  repoDir: string
  buildCommit: string
  getMainWindow: () => BrowserWindow | null
  sendStatus: (status: UpdateStatus) => void
}): Promise<void> {
  deps.sendStatus({ state: 'checking', userInitiated: true })
  const result = await checkForkUpdate(deps.repoDir, deps.buildCommit)
  if (result.kind === 'up-to-date') {
    deps.sendStatus({ state: 'not-available', userInitiated: true })
    return
  }
  if (result.kind === 'error') {
    deps.sendStatus({ state: 'error', message: result.message, userInitiated: true })
    return
  }
  deps.sendStatus({ state: 'idle' })
  if (
    !(await access(FORK_UPDATE_SCRIPT).then(
      () => true,
      () => false
    ))
  ) {
    deps.sendStatus({
      state: 'error',
      message: `${result.count} new commit(s), but ${FORK_UPDATE_SCRIPT} is missing.`,
      userInitiated: true
    })
    return
  }
  const more =
    result.count > result.commits.length
      ? `\n…and ${result.count - result.commits.length} more`
      : ''
  const options = {
    type: 'info' as const,
    message: `${result.count} new commit(s) on the fork's main`,
    detail:
      `${result.commits.join('\n')}${more}\n\n` +
      `Update builds main (several minutes), then quits Orca, installs and reopens it.\n` +
      `Log: ${FORK_UPDATE_LOG}`,
    buttons: ['Update', 'Later'],
    defaultId: 0,
    cancelId: 1
  }
  const win = deps.getMainWindow()
  const { response } = win
    ? await dialog.showMessageBox(win, options)
    : await dialog.showMessageBox(options)
  if (response === 0) {
    await startForkUpdateScript(deps.repoDir)
  }
}
