import { diagnosticsHandlers } from '@main/ipc/handlers/diagnostics'
import { doctorHandlers } from '@main/ipc/handlers/doctor'
import { doctorAgentHandlers } from '@main/ipc/handlers/doctorAgent'
import { diagnosticsRequestSchemas } from '@shared/ipc/schemas/diagnostics'
import { doctorRequestSchemas } from '@shared/ipc/schemas/doctor'
import { doctorAgentRequestSchemas } from '@shared/ipc/schemas/doctorAgent'

import type { RpcRegistry } from '../transport/registry'

/**
 * System diagnostics: the Doctor check engine, its agent analysis and the
 * diagnostic-bundle export/upload flow.
 *
 * The checks run on the server, so the findings describe the process that
 * actually talks to providers. Two desktop-only pieces stay inert: the bundle
 * export asks a native save dialog (there is none, so it reports "canceled"),
 * and path/relaunch actions have no server-side effect. Everything else — check
 * runs, connectivity probes, fixes, evidence and the upload flow — behaves as
 * on the desktop.
 */
export function registerDiagnosticsRoutes(registry: RpcRegistry): void {
  registry.register(doctorRequestSchemas, doctorHandlers)
  registry.register(doctorAgentRequestSchemas, doctorAgentHandlers)
  registry.register(diagnosticsRequestSchemas, diagnosticsHandlers)
}
