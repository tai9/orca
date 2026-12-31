/** Claude Code's own record of a `!` command: the agent reads it as one the person ran. */
const SHELL_TURN =
  /^\s*<bash-input>([\s\S]*?)<\/bash-input>\s*<bash-stdout>([\s\S]*)<\/bash-stdout>\s*<bash-stderr>([\s\S]*)<\/bash-stderr>\s*$/
const NO_OUTPUT = '(Bash completed with no output)'

export type ChatShellTurn = { command: string; stdout: string; stderr: string }

/** `! command` typed in a chat, or null for a message; `![alt](url)` is an image. */
export function chatShellCommandOf(text: string): string | null {
  return /^\s*!\s*([^\s!=[][\s\S]*)$/.exec(text)?.[1]?.trim() ?? null
}

// Output that prints these tags must not end its own envelope.
function withoutEnvelopeTags(text: string): string {
  return text.replace(/<(\/?bash-(?:input|stdout|stderr))>/g, '<\u200b$1>')
}

export function formatChatShellTurn({ command, stdout, stderr }: ChatShellTurn): string {
  const output = stdout.trimEnd()
  const errors = stderr.trimEnd()
  return [
    `<bash-input>${withoutEnvelopeTags(command)}</bash-input>`,
    `<bash-stdout>${withoutEnvelopeTags(output || (errors ? '' : NO_OUTPUT))}</bash-stdout>` +
      `<bash-stderr>${withoutEnvelopeTags(errors)}</bash-stderr>`
  ].join('\n')
}

export function parseChatShellTurn(text: string): ChatShellTurn | null {
  if (!text.trimStart().startsWith('<bash-input>')) {
    return null
  }
  const [, command, stdout, stderr] = SHELL_TURN.exec(text) ?? []
  return command === undefined || stdout === undefined || stderr === undefined
    ? null
    : { command, stdout: stdout === NO_OUTPUT ? '' : stdout, stderr }
}

/** What the person typed: `! command` for a command with its output, else the text itself. */
export function typedChatText(text: string): string {
  const turn = parseChatShellTurn(text)
  return turn ? `! ${turn.command}` : text
}

/** A command and its output as one code block; any other message as it is. */
export function chatShellTurnMarkdown(text: string): string {
  const turn = parseChatShellTurn(text)
  if (!turn) {
    return text
  }
  const plain = chatShellTurnText(turn)
  const longest = Math.max(2, ...Array.from(plain.matchAll(/`+/g), ([run]) => run.length))
  const fence = '`'.repeat(longest + 1)
  return `${fence}\n${plain}\n${fence}`
}

/** The turn as the person reads or copies it. */
export function chatShellTurnText({ command, stdout, stderr }: ChatShellTurn): string {
  return [`! ${command}`, stdout, stderr].filter(Boolean).join('\n')
}
