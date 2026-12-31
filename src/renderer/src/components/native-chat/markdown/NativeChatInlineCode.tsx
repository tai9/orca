import { CommentMarkdownDocumentCode } from '@/components/comment-markdown/comment-markdown-code-renderers'
import { chatShellCommandOf } from '#shared/native-chat/shell-command/chat-shell-turn'
import { NativeChatRunShellCommandButton } from '../shell-command/NativeChatRunShellCommandButton'

/** Agents suggest commands as `! command`; those run from where they are written. */
export function NativeChatInlineCode(
  props: React.ComponentProps<typeof CommentMarkdownDocumentCode>
): React.JSX.Element {
  const { children } = props
  // A fenced block's code ends in a newline and has its own button.
  const command =
    typeof children === 'string' && children.startsWith('! ') && !children.endsWith('\n')
      ? chatShellCommandOf(children)
      : null
  return (
    <>
      <CommentMarkdownDocumentCode {...props} />
      <NativeChatRunShellCommandButton command={command} inline />
    </>
  )
}
