import { CommentMarkdownDocumentCode } from '@/components/comment-markdown/comment-markdown-code-renderers'
import { runnableShellCode } from '../shell-command/native-chat-shell-run-context'
import { NativeChatRunShellCommandButton } from '../shell-command/NativeChatRunShellCommandButton'

/** Agents suggest commands as `! command`; those run from where they are written. */
export function NativeChatInlineCode(
  props: React.ComponentProps<typeof CommentMarkdownDocumentCode>
): React.JSX.Element {
  const { children } = props
  // A fenced block's code ends in a newline and has its own button.
  const command =
    typeof children === 'string' && children.startsWith('! ') && !children.endsWith('\n')
      ? runnableShellCode(undefined, children)
      : null
  return (
    <>
      <CommentMarkdownDocumentCode {...props} />
      <NativeChatRunShellCommandButton command={command} inline />
    </>
  )
}
