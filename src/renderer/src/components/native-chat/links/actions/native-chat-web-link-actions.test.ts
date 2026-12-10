import { beforeEach, describe, expect, it, vi } from 'vitest'

const noteFolder = vi.hoisted(() => vi.fn())
const openRouted = vi.hoisted(() => vi.fn())

vi.mock('@/lib/browser/navigation/http-link-external-browser', () => ({
  noteExternalBrowserSourceFolder: noteFolder
}))
vi.mock('@/lib/browser/navigation/http-link-destinations', () => ({
  buildHttpLinkActions: vi.fn(),
  httpLinkDirectClickDestination: vi.fn(),
  openRoutedHttpLink: openRouted
}))

import { openNativeChatWebLink } from './native-chat-web-link-actions'

const deps = {
  worktreeId: 'global-floating-terminal',
  sourceOwner: { kind: 'local' } as const,
  sourceFolder: '/Users/me/projects/app'
}

describe('openNativeChatWebLink', () => {
  beforeEach(() => {
    noteFolder.mockClear()
    openRouted.mockClear()
  })

  it('names the chat folder before a system-browser open', () => {
    openNativeChatWebLink('https://example.com', deps, 'system')
    expect(noteFolder).toHaveBeenCalledWith('/Users/me/projects/app')
    expect(noteFolder.mock.invocationCallOrder[0]).toBeLessThan(
      openRouted.mock.invocationCallOrder[0]!
    )
  })

  it('names it when routing decides the destination', () => {
    openNativeChatWebLink('https://example.com', deps, undefined)
    expect(noteFolder).toHaveBeenCalledWith('/Users/me/projects/app')
  })

  it('leaves no folder behind for an in-app open', () => {
    openNativeChatWebLink('https://example.com', deps, 'orca')
    expect(noteFolder).not.toHaveBeenCalled()
    expect(openRouted).toHaveBeenCalled()
  })
})
