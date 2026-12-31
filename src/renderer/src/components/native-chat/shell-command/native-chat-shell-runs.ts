import { useCallback, useSyncExternalStore } from 'react'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { sendMessageToAgent } from '@/lib/agent-session/messaging/agent-message-send'
import {
  formatChatShellTurn,
  type ChatShellTurn
} from '#shared/native-chat/shell-command/chat-shell-turn'
import { createNonSecureContextUuid } from '#shared/identifiers/non-secure-context-uuid'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import type { ChatShellCommandState } from '#shared/rpc-contract/structured-agent-session/agent-session-rpc-results'

const POLL_MS = 300
const READ_ATTEMPTS = 20
const SEND_ATTEMPTS = 60
const RETRY_MS = 1_000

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

// Outside React, so a run goes on and reports back after the person opens another chat.
const runsBySession = new Map<string, readonly NativeChatShellRun[]>()
const listeners = new Set<() => void>()
const NO_RUNS: readonly NativeChatShellRun[] = []

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

function write(sessionId: string, runs: readonly NativeChatShellRun[]): void {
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
  return runsBySession.get(sessionId) ?? NO_RUNS
}

function update({ id, chat }: NativeChatShellRun, change: Partial<NativeChatShellRun>): void {
  write(
    chat.sessionId,
    runsOf(chat.sessionId).map((run) => (run.id === id ? { ...run, ...change } : run))
  )
}

export function dismissNativeChatShellRun({ id, chat }: NativeChatShellRun): void {
  write(
    chat.sessionId,
    runsOf(chat.sessionId).filter((run) => run.id !== id)
  )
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
      const settled = /shell_command_(host_unsupported|not_found)/.test(String(error))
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
      target: { kind: 'structured-session', sessionId: run.chat.sessionId },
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
  try {
    let state = await callUntilAnswered(run, { kind: 'start', command })
    while (state.running) {
      update(run, { stdout: state.stdout, stderr: state.stderr })
      await wait(POLL_MS)
      state = await callUntilAnswered(run, { kind: 'read' })
    }
    const finished = { ...run, ...turnOf(run, state) }
    update(run, finished)
    await sendNativeChatShellRun(finished)
  } catch (error) {
    update(run, {
      phase: 'failed',
      failure: String(error).includes('shell_command_host_unsupported') ? 'unsupported' : 'lost'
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
