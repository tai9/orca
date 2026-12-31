import { createContext } from 'react'
import { isWindowsDesktopClient } from '@/lib/files/os-open/windows-path-access'

/** Runs a command in the pane's chat; null where the transcript has no chat to run it for. */
export const NativeChatShellRunnerContext = createContext<((command: string) => void) | null>(null)

/** The runner, only inside the agent's own answers: mail, Slack posts and sheets never offer it. */
export const NativeChatRunShellCommandContext = createContext<((command: string) => void) | null>(
  null
)

const POWERSHELL_LANGUAGES = new Set(['powershell', 'ps1', 'pwsh'])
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

// Characters that hide or reorder text, so what is drawn is not what would run.
const HIDDEN_CHARACTERS = /[\p{Cf}\p{Co}]|(?![\t\r\n])\p{Cc}/u

/** An escaped backslash at the end does not join the next line. */
function continues(line: string | undefined): boolean {
  return (/\\*$/.exec(line ?? '')?.[0].length ?? 0) % 2 === 1
}

/** Commands after `$ ` prompts, or null when what belongs to them is unclear. */
function promptedCommands(lines: readonly string[]): string | null {
  const commands: string[] = []
  for (const line of lines) {
    if (/^\s*\$ /.test(line)) {
      commands.push(line.replace(/^\s*\$ /, ''))
    } else if (continues(commands.at(-1))) {
      commands.push(line.replace(/^> /, ''))
    }
  }
  const quotes = commands.join('\n').match(/['"`]/g) ?? []
  const spansLines =
    commands.some((command) => command.includes('<<')) ||
    continues(commands.at(-1)) ||
    ["'", '"', '`'].some((quote) => quotes.filter((each) => each === quote).length % 2 === 1)
  return spansLines ? null : commands.join('\n')
}

/** What a code block runs: its commands without the prompts they are written after. */
export function runnableShellCode(language: string | undefined, code: string): string | null {
  if (HIDDEN_CHARACTERS.test(code)) {
    return null
  }
  const typed = /^\s*!\s+(\S[\s\S]*)$/.exec(code)?.[1]
  if (typed) {
    return typed.trim()
  }
  const languages = isWindowsDesktopClient() ? POWERSHELL_LANGUAGES : SHELL_LANGUAGES
  if (!languages.has(language?.toLowerCase() ?? '')) {
    return null
  }
  const lines = code.split('\n')
  const command = lines.some((line) => /^\s*\$ /.test(line)) ? promptedCommands(lines) : code
  return command?.trim() || null
}
