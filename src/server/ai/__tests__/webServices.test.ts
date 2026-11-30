import { describe, expect, it } from 'vitest'

import { WebAttachmentPresenceService, WebAutomationReplService, WebKnowledgeService } from '../webServices'

describe('web service stubs', () => {
  it('reports no pending remote attachment selections', async () => {
    await expect(new WebAttachmentPresenceService().list('session-a')).resolves.toEqual([])
  })

  it('has no knowledge bases', () => {
    expect(new WebKnowledgeService().hasAnyBase()).toBe(false)
  })

  it('reports the automation REPL as absent instead of crashing callers', async () => {
    const service = new WebAutomationReplService()
    expect(service.available).toBe(false)
    expect(service.isAccepting()).toBe(false)
    expect(service.getCallApps('cell')).toEqual([])
    await expect(service.acquireRun()).rejects.toThrow('not available in the web build')
    expect(() => service.beginRun()).toThrow('not available in the web build')
  })
})
