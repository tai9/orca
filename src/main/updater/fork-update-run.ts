import { spawnProcess } from '@orca/process-host'
import { watch } from 'node:fs'
import { mkdir, open, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import { errorMessage } from '#shared/errors/error-message'
import type { ForkBuild, ForkBuildStage, UpdateStatus } from '#shared/updater/update-status-types'

export const FORK_UPDATE_SCRIPT = join(homedir(), 'orca-fork-update.sh')
const FORK_UPDATE_LOG = join(homedir(), 'Library', 'Logs', 'orca-fork-update.log')

type SendStatus = (status: UpdateStatus) => void
type ReadyBuild = { repoDir: string; commit: string; forkBuild: ForkBuild }

/** What the log says when a stage begins, and roughly how much of the build is behind it. */
const STAGES: readonly { stage: ForkBuildStage; mark: string; percent: number }[] = [
  { stage: 'package', mark: '\u2022 electron-builder', percent: 70 },
  { stage: 'native', mark: 'build-native-for-platform', percent: 50 },
  { stage: 'compile', mark: '3/6 Build', percent: 10 }
]

let ready: ReadyBuild | null = null
let busy = false

/** A build or an install is running, so another check must not disturb it. */
export function isForkUpdateBusy(): boolean {
  return busy
}

function builtInfoPath(repoDir: string): string {
  return join(repoDir, 'dist/mac-arm64/Orca.app/Contents/Resources/orca-local-build.json')
}

async function readBuiltCommit(repoDir: string): Promise<string | null> {
  try {
    const { commit }: { commit?: unknown } = JSON.parse(
      await readFile(builtInfoPath(repoDir), 'utf8')
    )
    return typeof commit === 'string' ? commit : null
  } catch {
    return null
  }
}

/** The commit this run built and has not installed, while its app is still on disk. */
export async function readyForkBuildCommit(): Promise<string | null> {
  return ready && (await readBuiltCommit(ready.repoDir)) === ready.commit ? ready.commit : null
}

export function offerBuiltForkUpdate(sendStatus: SendStatus): void {
  if (ready) {
    const { commit, forkBuild } = ready
    sendStatus({ state: 'downloaded', version: commit.slice(0, 9), forkBuild })
  }
}

/** Reads the log as it grows, one read at a time however fast the build writes. */
function followLog(readLog: () => Promise<string>, onLog: (log: string) => void): () => void {
  let reading = false
  let grew = false
  const read = async (): Promise<void> => {
    grew = true
    if (reading) {
      return
    }
    reading = true
    while (grew) {
      grew = false
      await readLog().then(onLog, () => {})
    }
    reading = false
  }
  const watcher = watch(FORK_UPDATE_LOG, () => void read())
  // Losing the watch only freezes the step shown; the build still reports its end.
  watcher.on('error', () => watcher.close())
  return () => watcher.close()
}

type ScriptEnd = { ok: boolean; log: string }

/** Runs one half of the update script; it logs to a file because installing outlives this process. */
async function runScript(
  repoDir: string,
  phase: '--build-phase' | '--install-phase',
  onLog?: (log: string) => void
): Promise<ScriptEnd> {
  await mkdir(dirname(FORK_UPDATE_LOG), { recursive: true })
  const logFile = await open(FORK_UPDATE_LOG, 'a')
  const { size } = await logFile.stat()
  const readLog = async (): Promise<string> =>
    (await readFile(FORK_UPDATE_LOG)).subarray(size).toString('utf8')
  const child = spawnProcess({
    program: '/bin/zsh',
    args: [FORK_UPDATE_SCRIPT, phase],
    cwd: repoDir,
    detached: true,
    stdio: ['ignore', logFile.fd, logFile.fd]
  })
  const ended = new Promise<boolean>((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', (code) => resolve(code === 0))
  })
  child.unref()
  const stop = (): void => {
    if (child.pid) {
      try {
        process.kill(-child.pid, 'SIGTERM')
      } catch {
        // It already ended.
      }
    }
  }
  const stopFollowing = onLog ? followLog(readLog, onLog) : undefined
  // Only a build is watched; an install must outlive the quit it causes.
  if (onLog) {
    app.once('will-quit', stop)
  }
  try {
    const ok = await ended
    return { ok, log: await readLog() }
  } finally {
    stopFollowing?.()
    app.off('will-quit', stop)
    await logFile.close()
  }
}

function failureReason(log: string): string {
  const lines = log.split('\n').filter((line) => line.trim())
  const reason =
    lines.findLast((line) => line.startsWith('\u274c')) ??
    lines.findLast((line) => /error|failed/i.test(line)) ??
    lines.at(-1)
  return reason?.replace(/^\u274c\s*/, '').slice(0, 300) ?? 'The update script stopped early.'
}

/** Builds the fork's main in the background; the app stays open until the person restarts it. */
export async function startForkBuild(repoDir: string, sendStatus: SendStatus): Promise<void> {
  if (busy) {
    return
  }
  busy = true
  ready = null
  let forkBuild: ForkBuild = { stage: 'source', startedAt: Date.now(), logPath: FORK_UPDATE_LOG }
  const report = (percent: number): void =>
    sendStatus({ state: 'downloading', percent, version: '', forkBuild })
  report(0)
  try {
    const { ok, log } = await runScript(repoDir, '--build-phase', (partial) => {
      const reached = STAGES.find(({ mark }) => partial.includes(mark))
      if (busy && reached && reached.stage !== forkBuild.stage) {
        forkBuild = { ...forkBuild, stage: reached.stage }
        report(reached.percent)
      }
    })
    const commit = ok ? await readBuiltCommit(repoDir) : null
    busy = false
    if (!commit) {
      throw new Error(failureReason(log))
    }
    ready = { repoDir, commit, forkBuild }
    offerBuiltForkUpdate(sendStatus)
  } catch (error) {
    busy = false
    sendStatus({ state: 'error', message: errorMessage(error), userInitiated: true, forkBuild })
  }
}

/** Quits, installs the finished build and reopens; false when no fork build is waiting. */
export function installForkBuild(sendStatus: SendStatus): boolean {
  if (!ready) {
    return false
  }
  if (!busy) {
    void install(ready, sendStatus)
  }
  return true
}

async function install(
  { repoDir, commit, forkBuild }: ReadyBuild,
  sendStatus: SendStatus
): Promise<void> {
  busy = true
  const version = commit.slice(0, 9)
  sendStatus({ state: 'downloaded', version, installing: true, forkBuild })
  let message: string
  try {
    // Orca is gone before a successful install ends, so reaching the next line means it failed.
    message = failureReason((await runScript(repoDir, '--install-phase')).log)
  } catch (error) {
    message = errorMessage(error)
  }
  busy = false
  sendStatus({ state: 'error', message, userInitiated: true, forkBuild })
}
