import { basename } from 'node:path'
import { spawnProcess } from '@orca/process-host'
import { stripTerminalControl } from '#shared/terminal/protocol/escape/terminal-control-stripping'
import type { ChatShellCommandState } from '#shared/rpc-contract/structured-agent-session/agent-session-rpc-results'
import { terminateWindowsProcessTree } from '../../pty/process-retirement/windows-process-tree-kill'

const MARKER = '__ORCA_CHAT_SHELL_START__'
const MAX_OUTPUT_CHARS = 30_000
/** A program left in the background keeps the pipes open after its shell exits. */
const PIPE_DRAIN_MS = 250
const FORCE_KILL_MS = 2_000
const FINISHED_KEEP_MS = 10 * 60_000

type Run = {
  sessionId: string
  child: ReturnType<typeof spawnProcess>
  stdout: string
  stderr: string
  state: 'running' | 'done'
  stopped: boolean
  /** Stopped, and programs it started may still be ending. */
  ending: boolean
  exitCode: number | null
}

const runs = new Map<string, Run>()
let killsOnExit = false

function launch(command: string): { file: string; args: string[] } {
  if (process.platform === 'win32') {
    // Windows PowerShell writes to a pipe in the OEM code page unless told otherwise.
    const script = `[Console]::OutputEncoding = [Text.Encoding]::UTF8\n${command}`
    return { file: 'powershell.exe', args: ['-NoLogo', '-NonInteractive', '-Command', script] }
  }
  const shell = process.env.SHELL || (process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash')
  // Interactive, so the person's aliases and functions work; the marker drops what their rc prints.
  const mark = `printf '%s\\n' ${MARKER}`
  // Agents comment their commands; zsh reads those as commands in an interactive shell.
  const comments = basename(shell) === 'zsh' ? 'setopt interactivecomments; ' : ''
  return { file: shell, args: ['-ilc', `${comments}${mark}; ${mark} >&2\n${command}`] }
}

/** Keeps the end of long output, where errors are. */
function append(current: string, chunk: string): string {
  const next = current + chunk
  return next.length > MAX_OUTPUT_CHARS * 2 ? next.slice(-MAX_OUTPUT_CHARS * 2) : next
}

/** A progress line redraws itself; only its last state is worth reading. */
function lastRedraw(line: string): string {
  const drawn = line.replace(/\r+$/, '')
  return drawn.slice(drawn.lastIndexOf('\r') + 1)
}

function readable(raw: string, settled: boolean): string {
  const start = raw.indexOf(`${MARKER}\n`)
  if (start === -1 && !settled && process.platform !== 'win32' && raw.length <= MAX_OUTPUT_CHARS) {
    return ''
  }
  const text = (start === -1 ? raw : raw.slice(start + MARKER.length + 1))
    .replace(/\r\n/g, '\n')
    .split('\t')
    .map(stripTerminalControl)
    .join('\t')
    .split('\n')
    .map(lastRedraw)
    .join('\n')
  return text.length > MAX_OUTPUT_CHARS
    ? `… (earlier output left out)\n${text.slice(-MAX_OUTPUT_CHARS)}`
    : text
}

function killTree({ child }: Run, signal: 'SIGTERM' | 'SIGKILL'): void {
  if (child.pid === undefined) {
    return
  }
  if (process.platform === 'win32') {
    void terminateWindowsProcessTree(child.pid, { site: 'chat-shell-command' })
    return
  }
  try {
    process.kill(-child.pid, signal)
  } catch {
    // The group already ended.
  }
}

export function endChatShellCommands(): void {
  for (const run of runs.values()) {
    if (run.state === 'running' || run.ending) {
      killTree(run, 'SIGKILL')
    }
  }
}

function killAllOnExit(): void {
  if (killsOnExit) {
    return
  }
  killsOnExit = true
  process.on('exit', endChatShellCommands)
}

export function startChatShellCommand(args: {
  sessionId: string
  runId: string
  command: string
  cwd: string
  env: NodeJS.ProcessEnv
}): void {
  if (runs.has(args.runId)) {
    return
  }
  killAllOnExit()
  const { file, args: shellArgs } = launch(args.command)
  const child = spawnProcess({
    program: file,
    args: shellArgs,
    cwd: args.cwd,
    env: args.env,
    // No terminal: a program that asks a question fails at once instead of waiting forever.
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32'
  })
  const run: Run = {
    sessionId: args.sessionId,
    child,
    stdout: '',
    stderr: '',
    state: 'running',
    stopped: false,
    ending: false,
    exitCode: null
  }
  runs.set(args.runId, run)
  child.stdout?.setEncoding('utf8').on('data', (chunk: string) => {
    run.stdout = append(run.stdout, chunk)
  })
  child.stderr?.setEncoding('utf8').on('data', (chunk: string) => {
    run.stderr = append(run.stderr, chunk)
  })
  const finish = (exitCode: number | null): void => {
    if (run.state === 'done') {
      return
    }
    run.state = 'done'
    run.exitCode = exitCode
    child.stdout?.destroy()
    child.stderr?.destroy()
    setTimeout(() => runs.delete(args.runId), FINISHED_KEEP_MS).unref()
  }
  child.on('error', (error) => {
    run.stderr = append(run.stderr, error.message)
    finish(null)
  })
  child.on('close', (code) => finish(code))
  child.on('exit', (code) => setTimeout(() => finish(code), PIPE_DRAIN_MS))
}

function requireRun(sessionId: string, runId: string): Run {
  const run = runs.get(runId)
  if (run?.sessionId !== sessionId) {
    throw new Error('shell_command_not_found')
  }
  return run
}

export function stopChatShellCommand(sessionId: string, runId: string): void {
  const run = requireRun(sessionId, runId)
  if (run.state === 'done') {
    return
  }
  if (run.stopped) {
    return
  }
  run.stopped = true
  run.ending = true
  if (process.platform !== 'win32') {
    // An interactive shell ignores SIGTERM and would go on to its next command.
    run.child.kill('SIGKILL')
  }
  killTree(run, 'SIGTERM')
  setTimeout(() => {
    killTree(run, 'SIGKILL')
    run.ending = false
  }, FORCE_KILL_MS)
}

export function readChatShellCommand(sessionId: string, runId: string): ChatShellCommandState {
  const run = requireRun(sessionId, runId)
  const settled = run.state === 'done'
  return {
    running: !settled,
    stdout: readable(run.stdout, settled),
    stderr: readable(run.stderr, settled),
    stopped: run.stopped,
    exitCode: run.exitCode
  }
}
