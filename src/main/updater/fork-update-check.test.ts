import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ dialog: { showMessageBox: vi.fn() } }))

import { checkForkUpdate } from './fork-update-check'

const BUILD = 'a'.repeat(40)

describe('checkForkUpdate', () => {
  it('lists commits on local or origin main that the build lacks', async () => {
    const runGit = vi.fn(async (args: string[]) =>
      args[0] === 'log' ? 'b1 fix one\nb2 feat two\n' : ''
    )
    await expect(checkForkUpdate('/repo', BUILD, runGit)).resolves.toEqual({
      kind: 'available',
      count: 2,
      commits: ['b1 fix one', 'b2 feat two']
    })
    expect(runGit).toHaveBeenCalledWith(['fetch', '--quiet', 'origin', 'main'])
    expect(runGit).toHaveBeenCalledWith([
      'log',
      '--format=%h %s',
      `^${BUILD}`,
      'HEAD',
      'origin/main'
    ])
  })

  it('reports up to date when nothing is newer', async () => {
    await expect(checkForkUpdate('/repo', BUILD, async () => '')).resolves.toEqual({
      kind: 'up-to-date'
    })
  })

  it('caps the listed commits but keeps the full count', async () => {
    const log = Array.from({ length: 14 }, (_, i) => `c${i} change`).join('\n')
    const result = await checkForkUpdate('/repo', BUILD, async (args) =>
      args[0] === 'log' ? log : ''
    )
    expect(result).toMatchObject({ kind: 'available', count: 14 })
    expect(result.kind === 'available' && result.commits).toHaveLength(10)
  })

  it('turns a git failure into an error', async () => {
    const result = await checkForkUpdate('/repo', BUILD, async () => {
      throw new Error('offline')
    })
    expect(result).toMatchObject({ kind: 'error' })
  })

  it('needs both the repo and the build commit', async () => {
    await expect(checkForkUpdate('', BUILD, async () => '')).resolves.toMatchObject({
      kind: 'error'
    })
  })
})
