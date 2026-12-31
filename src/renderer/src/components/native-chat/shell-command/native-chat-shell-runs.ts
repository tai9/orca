import { useCallback, useSyncExternalStore } from 'react'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { sendMessageToAgent } from '@/lib/agent-session/messaging/agent-message-send'
import {
  formatChatShellTurn,
  type ChatShellTurn
} from '#shared/native-chat/shell-command/chat-shell-turn'
import { isRefusedByHost } from '#shared/older-versions/hosts-before'
import { createNonSecureContextUuid } from '#shared/identifiers/non-secure-context-uuid'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import type { ChatShellCommandState } from '#shared/rpc-contract/structured-agent-session/agent-session-rpc-results'

const POLL_MS = 300
const READ_ATTEMPTS = 20
const SEND_ATTEMPTS = 60
const RETRY_MS = 1_000
const SAVED_KEY = 'orca.nativeChatShellRuns'

export type NativeChatShellChat = {
  sessionId: string
  worktreeId: string
  target: RuntimeClientTarget
}

export type NativeChatShellRun = {
  id: string
  chat: NativeChatShellChat
  command: string
  stdout: string
  stderr: string
  /** `sent` runs leave the list: the transcript draws them. */
  phase: 'running' | 'stopping' | 'sending' | 'failed' | 'unsent'
  failure?: 'unsupported' | 'lost'
}

type SavedRun = NativeChatShellRun & { shownIn: string }

/** Runs a window reload interrupted; the host still has them. One caught mid-send may have arrived, so it asks. */
function savedRuns(): SavedRun[] {
  try {
    const saved: SavedRun[] = JSON.parse(sessionStorage.getItem(SAVED_KEY) ?? '[]')
    return saved.map((run) => (run.phase === 'sending' ? { ...run, phase: 'unsent' } : run))
  } catch {
    return []
  }
}

// Outside React, so a run goes on and reports back after the person opens another chat.
const runsBySession = new Map<string, readonly NativeChatShellRun[]>()
/** `/clear` gives a chat a new session; the host keeps the run under the one that started it. */
const replacedBy = new Map<string, string>()
const listeners = new Set<() => void>()
const NO_RUNS: readonly NativeChatShellRun[] = []

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

function currentSessionId(sessionId: string): string {
  const next = replacedBy.get(sessionId)
  return next === undefined ? sessionId : currentSessionId(next)
}

function saveRuns(): void {
  try {
    // Output of a live run is read again; only a finished one has to carry its own.
    const runs = [...runsBySession].flatMap(([sessionId, runs]) =>
      runs.map((run) => ({
        ...run,
        shownIn: sessionId,
        ...(run.phase === 'running' || run.phase === 'stopping' ? { stdout: '', stderr: '' } : {})
      }))
    )
    sessionStorage.setItem(SAVED_KEY, JSON.stringify(runs))
  } catch {
    // Storage is full or off: a reload then loses sight of the run.
  }
}

function write(startedIn: string, runs: readonly NativeChatShellRun[]): void {
  const sessionId = currentSessionId(startedIn)
  if (runs.length === 0) {
    runsBySession.delete(sessionId)
  } else {
    runsBySession.set(sessionId, runs)
  }
  for (const listener of listeners) {
    listener()
  }
}

function runsOf(sessionId: string): readonly NativeChatShellRun[] {
  return runsBySession.get(currentSessionId(sessionId)) ?? NO_RUNS
}

function update({ id, chat }: NativeChatShellRun, change: Partial<NativeChatShellRun>): void {
  write(
    chat.sessionId,
    runsOf(chat.sessionId).map((run) => (run.id === id ? { ...run, ...change } : run))
  )
  if (change.phase) {
    saveRuns()
  }
}

export function dismissNativeChatShellRun({ id, chat }: NativeChatShellRun): void {
  write(
    chat.sessionId,
    runsOf(chat.sessionId).filter((run) => run.id !== id)
  )
  saveRuns()
}

/** Retries through a chat that is still being created and a host that drops for a moment. */
async function callUntilAnswered(
  run: NativeChatShellRun,
  action: { kind: 'start'; command: string } | { kind: 'read' }
): Promise<ChatShellCommandState> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await callStructuredAgentSession(run.chat.target, 'agentSession.shellCommand', {
        sessionId: run.chat.sessionId,
        runId: run.id,
        action
      })
    } catch (error) {
      const settled =
        isRefusedByHost(error) || /shell_command_(host_unsupported|not_found)/.test(String(error))
      if (settled || attempt === READ_ATTEMPTS) {
        throw error
      }
      await wait(RETRY_MS)
    }
  }
}

function turnOf(run: NativeChatShellRun, state: ChatShellCommandState): ChatShellTurn {
  const ending = state.stopped
    ? 'Stopped by the user'
    : state.exitCode
      ? `Exit code ${state.exitCode}`
      : ''
  return {
    command: run.command,
    stdout: state.stdout,
    stderr: [state.stderr.trimEnd(), ending].filter(Boolean).join('\n')
  }
}

/** The output goes to the agent as the person's turn, or waits in its queue while it works. */
export async function sendNativeChatShellRun(run: NativeChatShellRun): Promise<void> {
  update(run, { phase: 'sending' })
  const prompt = formatChatShellTurn(run)
  for (let attempt = 0; attempt < SEND_ATTEMPTS; attempt++) {
    const { status } = await sendMessageToAgent({
      worktreeId: run.chat.worktreeId,
      target: { kind: 'structured-session', sessionId: currentSessionId(run.chat.sessionId) },
      prompt
    }).catch(() => ({ status: 'not-writable' as const }))
    if (status === 'sent' || status === 'unconfirmed') {
      dismissNativeChatShellRun(run)
      return
    }
    if (status !== 'not-ready') {
      break
    }
    await wait(RETRY_MS)
  }
  update(run, { phase: 'unsent' })
}

export async function runNativeChatShellCommand(
  chat: NativeChatShellChat,
  command: string
): Promise<void> {
  const run: NativeChatShellRun = {
    id: createNonSecureContextUuid(),
    chat,
    command,
    stdout: '',
    stderr: '',
    phase: 'running'
  }
  write(chat.sessionId, [...runsOf(chat.sessionId), run])
  saveRuns()
  await followRun(run, { kind: 'start', command })
}

/** Finds a run again after its host was out of reach. */
export async function resumeNativeChatShellRun(run: NativeChatShellRun): Promise<void> {
  update(run, { phase: 'running', failure: undefined })
  await followRun(run, { kind: 'read' })
}

async function followRun(
  run: NativeChatShellRun,
  first: { kind: 'start'; command: string } | { kind: 'read' }
): Promise<void> {
  try {
    let state = await callUntilAnswered(run, first)
    while (state.running) {
      update(run, { stdout: state.stdout, stderr: state.stderr })
      await wait(POLL_MS)
      state = await callUntilAnswered(run, { kind: 'read' })
    }
    const finished = { ...run, ...turnOf(run, state) }
    update(run, turnOf(run, state))
    await sendNativeChatShellRun(finished)
  } catch (error) {
    update(run, {
      phase: 'failed',
      failure:
        isRefusedByHost(error) || String(error).includes('shell_command_host_unsupported')
          ? 'unsupported'
          : 'lost'
    })
  }
}

export function stopNativeChatShellRun(run: NativeChatShellRun): void {
  update(run, { phase: 'stopping' })
  void callStructuredAgentSession(run.chat.target, 'agentSession.shellCommand', {
    sessionId: run.chat.sessionId,
    runId: run.id,
    action: { kind: 'stop' }
  }).catch(() => update(run, { phase: 'running' }))
}

export function useNativeChatShellRuns(sessionId: string): readonly NativeChatShellRun[] {
  return useSyncExternalStore(
    useCallback((listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }, []),
    () => runsOf(sessionId)
  )
}

/** Keeps a chat's runs in view, and their output going to it, once `/clear` replaced its session. */
export function moveNativeChatShellRuns(from: string, to: string): void {
  const runs = runsOf(from)
  if (from === to || runs.length === 0) {
    return
  }
  write(from, NO_RUNS)
  replacedBy.set(from, to)
  write(to, [...runsOf(to), ...runs])
  saveRuns()
}

for (const run of savedRuns()) {
  if (run.shownIn !== run.chat.sessionId) {
    replacedBy.set(run.chat.sessionId, run.shownIn)
  }
  write(run.shownIn, [...runsOf(run.shownIn), run])
  if (run.phase === 'running' || run.phase === 'stopping') {
    void resumeNativeChatShellRun(run)
  }
}
