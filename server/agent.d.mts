export function isSafeBaseUrl(raw: string): boolean

export function resolveProviderConfig(
  env: Record<string, string | undefined>,
  override?: {
    provider?: string
    model?: string
    apiKey?: string
    baseUrl?: string
  },
): {
  configured: boolean
  provider: string
  model: string
  source?: 'user' | 'server'
  reason?: string
  apiKey?: string
  baseUrl?: string
}

export function agentHandler(
  env?: Record<string, string | undefined>,
  fetchImpl?: typeof fetch,
): (req: Request) => Promise<Response>
