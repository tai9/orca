import type { TerminalLinkPointerGesture } from './gestures/terminal-link-pointer-gesture'
import {
  isTerminalLinkActionActivation,
  isTerminalMiddleClickActivation
} from './gestures/terminal-link-activation'
import {
  isLinkActionsChord,
  withoutAlternateShortcut,
  type TerminalLinkClickBehavior
} from './gestures/terminal-link-click-behavior'
import type { HttpLinkSourceOwner } from '@/lib/browser/navigation/http-link-routing'
import type { LinkActionRequest } from '@/components/link-actions/link-action-request'

export type TerminalLinkActionRequest = LinkActionRequest & { paneId: number }

export type TerminalLinkActionRequester = (request: TerminalLinkActionRequest) => void

export type TerminalLinkActionContext = {
  paneId: number
  pointerGesture: TerminalLinkPointerGesture
  claimPtyMouse: () => boolean
  request: TerminalLinkActionRequester
  focusTerminal: () => void
  plainClickBehavior?: TerminalLinkClickBehavior
  middleClickBehavior?: TerminalLinkClickBehavior
  /** The host running the pane's shell; absent reads as not this machine. */
  sourceOwner?: HttpLinkSourceOwner
}

type LinkActionDetails = Pick<
  TerminalLinkActionRequest,
  'destination' | 'copyValue' | 'kind' | 'primary' | 'alternate' | 'secondaryActions'
> & {
  /** Runs only once the actions are shown, so a click that just opens the link asks nothing. */
  lookUpCopyValue?: () => Promise<string>
}

export function requestTerminalLinkAction(
  event: MouseEvent | undefined,
  context: TerminalLinkActionContext | null | undefined,
  { lookUpCopyValue, ...details }: LinkActionDetails
): boolean {
  const asksWithChord = isLinkActionsChord(event, context?.plainClickBehavior)
  if (
    !event ||
    !context ||
    !(
      asksWithChord ||
      (isTerminalLinkActionActivation(event) && context.plainClickBehavior !== 'none') ||
      (isTerminalMiddleClickActivation(event) && context.middleClickBehavior !== 'none')
    ) ||
    !context.pointerGesture.canRequestAction(event)
  ) {
    return false
  }

  // A modifier click is already kept from the program on screen.
  if (!asksWithChord && !context.claimPtyMouse()) {
    return false
  }
  event.preventDefault()
  const middleClick = isTerminalMiddleClickActivation(event)
  const behavior = middleClick ? context.middleClickBehavior : context.plainClickBehavior
  if (!asksWithChord && (behavior === 'open' || behavior === 'orca')) {
    context.focusTerminal()
    details.primary?.run()
    return true
  }
  if (middleClick && context.middleClickBehavior !== 'actions') {
    return false
  }
  context.request({
    ...(asksWithChord ? withoutAlternateShortcut(details) : details),
    ...(lookUpCopyValue ? { pendingCopyValue: lookUpCopyValue() } : {}),
    paneId: context.paneId,
    anchorX: event.clientX,
    anchorY: event.clientY,
    restoreFocus: context.focusTerminal
  })
  return true
}
