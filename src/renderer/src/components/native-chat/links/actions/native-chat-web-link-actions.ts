import type { LinkActionRequest } from '@/components/link-actions/link-action-request'
// Chat shares the terminal's link-click vocabulary: plain click asks, modifier click opens.
import {
  isTerminalLinkActionActivation,
  isTerminalLinkDirectActivation
} from '@/components/terminal-pane/links/gestures/terminal-link-activation'
import {
  isLinkActionsChord,
  plainClickLinkDestinations,
  withoutAlternateShortcut,
  type TerminalLinkClickBehavior
} from '@/components/terminal-pane/links/gestures/terminal-link-click-behavior'
import {
  buildHttpLinkActions,
  httpLinkDirectClickDestination,
  openRoutedHttpLink,
  type HttpLinkActionDestinations,
  type HttpLinkDestination
} from '@/lib/browser/navigation/http-link-destinations'
import type { HttpLinkSourceOwner } from '@/lib/browser/navigation/http-link-routing'
import { noteExternalBrowserSourceFolder } from '@/lib/browser/navigation/http-link-external-browser'
import { beginLinkOpenRequest } from '@/lib/links/link-open-request'
import type { NativeChatFileLinkContext } from './native-chat-file-link-context'

export type NativeChatWebLinkDeps = {
  worktreeId: string
  sourceTabId?: string | null
  sourceOwner: HttpLinkSourceOwner
  /** The chat's folder; a system-browser open picks and remembers its browser by it. */
  sourceFolder?: string | null
  openWebInOwnerWindow?: NativeChatFileLinkContext['openWebInOwnerWindow']
  destinations: HttpLinkActionDestinations
  /** Off: a plain click opens the routed destination outright, as it did before actions existed. */
  actionsEnabled: boolean
  plainClickBehavior?: TerminalLinkClickBehavior
  restoreFocus: () => void
  request: (request: LinkActionRequest) => void
}

type ChatLinkMouseEvent = Pick<
  MouseEvent,
  'altKey' | 'clientX' | 'clientY' | 'ctrlKey' | 'metaKey' | 'shiftKey'
> & {
  detail?: number
  currentTarget?: Pick<HTMLElement, 'getBoundingClientRect'>
  button?: number
  preventDefault: () => void
}

export function openNativeChatWebLink(
  url: string,
  deps: Pick<
    NativeChatWebLinkDeps,
    'worktreeId' | 'sourceOwner' | 'sourceTabId' | 'sourceFolder' | 'openWebInOwnerWindow'
  >,
  destination: HttpLinkDestination | undefined,
  openInSourceGroup = false
): void {
  if (destination === 'orca' && !openInSourceGroup && deps.openWebInOwnerWindow?.(url)) {
    beginLinkOpenRequest()
    return
  }
  // Why: a chat's workspace id may carry no folder (floating, folder workspaces), so say it here.
  // An in-app open never reaches the system browser, so it must not leave a folder for a later one.
  if (destination !== 'orca') {
    noteExternalBrowserSourceFolder(deps.sourceFolder)
  }
  openRoutedHttpLink(url, {
    worktreeId: deps.worktreeId,
    ...(deps.sourceTabId ? { sourceTabId: deps.sourceTabId } : {}),
    ...(openInSourceGroup ? { openInSourceGroup: true } : {}),
    sourceOwner: deps.sourceOwner,
    modifierHeld: false,
    ...(destination ? { forceDestination: destination } : {})
  })
}

/** Returns true when the click was consumed; false leaves the anchor's default. */
export function handleNativeChatWebLink(
  event: ChatLinkMouseEvent,
  url: string,
  deps: NativeChatWebLinkDeps
): boolean {
  const open = (destination: HttpLinkDestination | undefined): void =>
    openNativeChatWebLink(url, deps, destination)

  const asksWithChord = isLinkActionsChord(event, deps.plainClickBehavior)
  if (!asksWithChord && isTerminalLinkDirectActivation(event)) {
    event.preventDefault()
    open(httpLinkDirectClickDestination(deps.destinations, event.shiftKey))
    return true
  }
  if (!asksWithChord && !isTerminalLinkActionActivation(event)) {
    return false
  }

  if (!asksWithChord && !deps.actionsEnabled) {
    if (deps.plainClickBehavior === 'none') {
      return false
    }
    event.preventDefault()
    open(plainClickLinkDestinations(event, deps.plainClickBehavior, deps.destinations).primary)
    return true
  }
  event.preventDefault()
  const keyboardAnchor = event.detail === 0 ? event.currentTarget?.getBoundingClientRect() : null
  const actions = buildHttpLinkActions(deps.destinations, open, {
    ...deps,
    url,
    openInSourceGroup: () => openNativeChatWebLink(url, deps, 'orca', true)
  })
  deps.request({
    anchorX: keyboardAnchor?.left ?? event.clientX,
    anchorY: keyboardAnchor?.bottom ?? event.clientY,
    destination: url,
    kind: 'url',
    restoreFocus: deps.restoreFocus,
    ...(asksWithChord ? withoutAlternateShortcut(actions) : actions)
  })
  return true
}
