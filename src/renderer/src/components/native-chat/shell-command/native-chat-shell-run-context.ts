import { createContext } from 'react'

/** Runs a command the agent wrote; null where the transcript has no chat to run it for. */
export const NativeChatRunShellCommandContext = createContext<((command: string) => void) | null>(
  null
)

const SHELL_LANGUAGES = new Set([
  'bash',
  'console',
  'fish',
  'sh',
  'shell',
  'shellscript',
  'shell-session',
  'terminal',
  'zsh'
])

/** What a code block runs: its commands without the prompts they are written after. */
export function runnableShellCode(language: string | undefined, code: string): string | null {
  const typed = /^\s*!\s+(\S[\s\S]*)$/.exec(code)?.[1]
  if (typed) {
    return typed.trim()
  }
  if (!SHELL_LANGUAGES.has(language?.toLowerCase() ?? '')) {
    return null
  }
  const lines = code.split('\n')
  const prompted = lines.filter((line) => /^\s*\$ /.test(line))
  // A pasted session mixes commands with what they printed.
  const command = (
    prompted.length > 0 ? prompted.map((line) => line.replace(/^\s*\$ /, '')) : lines
  )
    .join('\n')
    .trim()
  return command || null
}
