import { readdirSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { parse } from 'vue/compiler-sfc'
import ts from 'typescript'

let problems = 0
function lint(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const filename = join(directory, entry.name)
    if (entry.isDirectory()) {
      lint(filename)
      continue
    }
    const ext = extname(filename)
    if (!['.mjs', '.js', '.ts', '.vue', '.css'].includes(ext)) continue
    const content = readFileSync(filename, 'utf8')
    const findings = []
    if (!content.endsWith('\n')) findings.push('missing final newline')
    if (/[\t ]+\r?$/m.test(content)) findings.push('trailing whitespace')
    if (ext === '.vue') findings.push(...parse(content, { filename }).errors)
    if (ext === '.ts') findings.push(...ts.transpileModule(content, { fileName: filename, reportDiagnostics: true,
      compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext } }).diagnostics.map(d => String(d.messageText)))
    if (ext === '.js' || ext === '.mjs') {
      const check = spawnSync(process.execPath, ['--check', filename], { encoding: 'utf8' })
      if (check.status !== 0) findings.push(check.stderr || 'Could not run syntax check')
    }
    for (const finding of findings) console.error(filename, String(finding))
    problems += findings.length
  }
}
for (const folder of ['app', 'server', 'scripts', '../tests']) lint(folder)
process.exitCode = problems ? 1 : 0
