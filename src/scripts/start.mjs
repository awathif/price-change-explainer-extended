import { spawn } from 'node:child_process'
import { once } from 'node:events'

const environment = {
  LEGACY_EXPORTS: '../sample_data/exports',
  LEGACY_COMPANY: '../sample_data/company_files',
  AI_PROMPT_PATH: '../prompts/reason-themes-v1.txt',
  ...process.env,
  NODE_ENV: 'production',
  HOST: process.env.HOST || '127.0.0.1',
}
const initialization = spawn(process.execPath, ['scripts/operate.mjs', 'init'], { env: environment, stdio: 'inherit' })
const [initialStatus] = await once(initialization, 'exit')
if (initialStatus !== 0) process.exit(initialStatus ?? 1)
delete environment.ADMIN_NAME
delete environment.ADMIN_EMAIL
delete environment.ADMIN_PASSWORD
const server = spawn(process.execPath, ['.output/server/index.mjs'], { env: environment, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.kill(signal))
const [status] = await once(server, 'exit')
process.exitCode = status ?? 0
