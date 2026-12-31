import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { ChatShellTurn } from '#shared/native-chat/shell-command/chat-shell-turn'

/** A `!` command with its output directly beneath it. */
export function NativeChatShellTurnBody({
  turn: { command, stdout, stderr },
  running = false,
  className
}: {
  turn: ChatShellTurn
  running?: boolean
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  const hasOutput = Boolean(stdout || stderr)
  return (
    <div dir="ltr" className={cn('min-w-0 font-mono text-chat-code leading-[1.625]', className)}>
      <div className="flex min-w-0 gap-2 text-chat-foreground-strong">
        <span aria-hidden className="shrink-0 select-none font-semibold text-primary">
          !
        </span>
        <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{command}</span>
      </div>
      {hasOutput || !running ? (
        // Reversed, so long output rests at its end, where the result is.
        <div className="scrollbar-sleek mt-1 flex max-h-72 flex-col-reverse overflow-y-auto ps-4">
          <pre className="m-0 whitespace-pre-wrap font-mono text-chat-code-foreground [overflow-wrap:anywhere]">
            {hasOutput ? (
              <>
                {stdout}
                {stdout && stderr && !stdout.endsWith('\n') ? '\n' : null}
                {stderr ? <span className="text-destructive">{stderr}</span> : null}
              </>
            ) : (
              <span className="text-chat-foreground-faint">
                {t('components.native-chat.shellCommand.noOutput', '(No output)')}
              </span>
            )}
          </pre>
        </div>
      ) : null}
    </div>
  )
}
