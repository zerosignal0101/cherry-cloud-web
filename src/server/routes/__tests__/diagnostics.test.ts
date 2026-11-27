import { describe, expect, it } from 'vitest'

import { registerDiagnosticsRoutes } from '../diagnostics'
import { RpcRegistry } from '../../transport/registry'

describe('web diagnostics routes', () => {
  it('serves the doctor, doctor agent and diagnostic bundle domains', () => {
    const registry = new RpcRegistry()
    registerDiagnosticsRoutes(registry)

    for (const route of [
      'diagnostics.doctor.run',
      'diagnostics.doctor.run_contextual',
      'diagnostics.doctor.cancel',
      'diagnostics.doctor.fix',
      'diagnostics.doctor.connectivity',
      'diagnostics.doctor.agent.start',
      'diagnostics.doctor.agent.apply',
      'diagnostics.bundle.inspect',
      'diagnostics.bundle.upload',
      'diagnostics.report.refresh'
    ]) {
      expect(registry.has(route), route).toBe(true)
    }
  })
})
