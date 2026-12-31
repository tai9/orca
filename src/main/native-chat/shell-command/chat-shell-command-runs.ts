import { spawn, type ChildProcess } from 'node:child_process'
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
  child: ChildProcess
  stdout: string
  stderr: string
  state: 'running' | 'done'
  stopped: boolean
  exitCode: number | null
}

const runs = new Map<string, Run>()
let killsOnExit = false

function launch(command: string): { file: string; args: string[] } {
  if (process.platform === 'win32') {
    return { file: 'powershell.exe', args: ['-NoLogo', '-NonInteractive', '-Command', command] }
  }
  const shell = process.env.SHELL || (process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash')
  // Interactive, so the person's aliases and functions work; the marker drops what their rc prints.
  const mark = `printf '%s\\n' ${MARKER}`
  return { file: shell, args: ['-ilc', `${mark}; ${mark} >&2\n${command}`] }
}

/** Keeps the end of long output, where errors are. */
function append(current: string, chunk: string): string {
  const next = current + chunk
  return next.length > MAX_OUTPUT_CHARS * 2 ? next.slice(-MAX_OUTPUT_CHARS * 2) : next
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
    // A progress line redraws itself; only its last state is worth reading.
    .replace(/[^\n]*\r(?=[^\n])/g, '')
  return text.length > MAX_OUTPUT_CHARS
    ? `… (earlier output left out)\n${text.slice(-MAX_OUTPUT_CHARS)}`
    : text
}

function killRun({ child }: Run, signal: 'SIGTERM' | 'SIGKILL'): void {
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

function killAllOnExit(): void {
  if (killsOnExit) {
    return
  }
  killsOnExit = true
  process.on('exit', () => {
    for (const run of runs.values()) {
      if (run.state === 'running') {
        killRun(run, 'SIGKILL')
      }
    }
  })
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
  const child = spawn(file, shellArgs, {
    cwd: args.cwd,
    env: args.env,
    // No terminal: a program that asks a question fails at once instead of waiting forever.
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
    windowsHide: true
  })
  const run: Run = {
    sessionId: args.sessionId,
    child,
    stdout: '',
    stderr: '',
    state: 'running',
    stopped: false,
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
  run.stopped = true
  killRun(run, 'SIGTERM')
  // An interactive shell ignores SIGTERM.
  setTimeout(() => run.state === 'running' && killRun(run, 'SIGKILL'), FORCE_KILL_MS).unref()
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
