import { useContext } from 'react'
import { Play } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { NativeChatRunShellCommandContext } from './native-chat-shell-run-context'

/** Runs a command the agent wrote, as if the person had typed it after `!`. */
export function NativeChatRunShellCommandButton({
  command,
  inline = false
}: {
  command: string | null
  inline?: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const run = useContext(NativeChatRunShellCommandContext)
  if (!run || !command) {
    return null
  }
  const label = t('components.native-chat.shellCommand.run', 'Run command')
  return (
    <button
      type="button"
      onClick={() => run(command)}
      aria-label={label}
      title={label}
      className={cn(
        'shrink-0 items-center justify-center rounded-md text-chat-foreground-faint transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
        inline ? 'ms-0.5 inline-flex size-5 align-text-bottom' : 'flex size-6'
      )}
    >
      <Play className={inline ? 'size-3' : 'size-3.5'} />
    </button>
  )
}
