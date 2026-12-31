import { isExactQuietMarker } from '../../../bot-quiet-result'
import type { NativeChatMessage } from '../../native-chat-types'
import { chatShellTurnText, parseChatShellTurn } from '../../shell-command/chat-shell-turn'
import { deriveNativeChatRowContent } from '../row-content/native-chat-row-content'
import { withoutSentImagePromptMarkers } from '../images/native-chat-sent-image-prompt-markers'
import { nativeChatBlocksInOwnWords } from '../pending-sends/native-chat-stopped-before-start'
import { withoutNativeChatVisualDirectiveLines } from '../../visuals/native-chat-visual-directive'

/** What a message's Copy action copies: its words, less any agent visual lines. */
export function nativeChatMessageCopyText(
  message: Pick<NativeChatMessage, 'role' | 'blocks'>,
  /** Orca's lines in the reader's words; without them, the stored text. */
  labels: { stopped?: string; nothingToReport?: string } = {}
): string {
  const { markdown } = deriveNativeChatRowContent(
    nativeChatBlocksInOwnWords(withoutSentImagePromptMarkers(message), labels.stopped)
  )
  if (labels.nothingToReport && message.role === 'assistant' && isExactQuietMarker(markdown)) {
    return labels.nothingToReport
  }
  if (message.role === 'user') {
    const shellTurn = parseChatShellTurn(markdown)
    return shellTurn ? chatShellTurnText(shellTurn) : markdown
  }
  return withoutNativeChatVisualDirectiveLines(markdown)
}
