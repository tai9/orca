import { describe, expect, it } from 'vitest'
import { claudeResumeConfigDir } from './claude-resume-config-dir'
import { buildAgentResumeStartupPlan } from './tui-agent-resume-startup'

const session = (transcriptPath?: string) => ({
  key: 'session_id' as const,
  id: 'abc',
  ...(transcriptPath ? { transcriptPath } : {})
})

describe('claudeResumeConfigDir', () => {
  it('names a wrapper config folder the transcript lives in', () => {
    expect(
      claudeResumeConfigDir(session('/Users/me/.claude-work/projects/-Users-me-app/abc.jsonl'))
    ).toBe('/Users/me/.claude-work')
  })

  it('leaves the default folder, Orca accounts and unknown paths alone', () => {
    expect(claudeResumeConfigDir(session('/Users/me/.claude/projects/-x/abc.jsonl'))).toBeNull()
    expect(
      claudeResumeConfigDir(
        session(
          '/Users/me/Library/Application Support/orca/claude-profiles/p1/home/projects/-x/abc.jsonl'
        )
      )
    ).toBeNull()
    expect(claudeResumeConfigDir(session())).toBeNull()
    expect(
      claudeResumeConfigDir(session('C:\\Users\\me\\.claude-work\\projects\\x\\abc.jsonl'))
    ).toBeNull()
  })
})

describe('Claude resume in a wrapper config folder', () => {
  const plan = (shell: 'posix' | 'powershell', transcriptPath?: string) =>
    buildAgentResumeStartupPlan({
      agent: 'claude',
      providerSession: session(transcriptPath),
      cmdOverrides: {},
      platform: shell === 'posix' ? 'darwin' : 'win32',
      shell
    })!.launchCommand

  it('resumes in the folder the conversation was written in', () => {
    expect(plan('posix', '/Users/me/.claude-work/projects/-x/abc.jsonl')).toMatch(
      /^CLAUDE_CONFIG_DIR='?\/Users\/me\/\.claude-work'? claude .*'?--resume'? '?abc'?/
    )
  })

  it('changes nothing for the default folder or a Windows shell', () => {
    expect(plan('posix', '/Users/me/.claude/projects/-x/abc.jsonl')).not.toContain(
      'CLAUDE_CONFIG_DIR'
    )
    expect(plan('powershell', '/Users/me/.claude-work/projects/-x/abc.jsonl')).not.toContain(
      'CLAUDE_CONFIG_DIR'
    )
  })
})
