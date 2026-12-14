export function resolveProviderConfig(env: Record<string, string | undefined>): {
  configured: boolean
  provider: string
  model: string
  reason?: string
  apiKey?: string
  baseUrl?: string
}

export function agentHandler(
  env?: Record<string, string | undefined>,
  fetchImpl?: typeof fetch,
): (req: Request) => Promise<Response>
