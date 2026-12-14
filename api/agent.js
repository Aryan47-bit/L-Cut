import { agentHandler } from '../server/agent.mjs'

export default { fetch: agentHandler(process.env) }
