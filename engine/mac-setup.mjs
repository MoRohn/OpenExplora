// Opt-in bootstrap only. The bundled core has no dependency on Python or uv.
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, mkdirSync, statfsSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { totalmem } from 'node:os'
const archive = 'uv-aarch64-apple-darwin'
const checksum = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const match = (path, digest) => existsSync(path) && checksum(path) === digest
export function device(ram, os, space, pressure, thermal, apple) {
  const [major, minor] = os.split('.').map(Number)
  const capable = apple && (major > 26 || (major === 26 && minor >= 2)) && ram >= 24
  const reason = !capable
    ? 'Glimmer requires an Apple silicon Mac running macOS 26.2 or later with 24 GiB or more.'
    : pressure < 15 || thermal
      ? 'Wait for memory and thermal headroom.'
      : space < 21
        ? 'Allow 21 GiB free for the checkpoint and runtime.'
        : ''
  return {
    os,
    pressure,
    thermal,
    capable,
    reason,
    context: capable ? (ram >= 48 ? 16384 : 8192) : 0,
    workers: 1,
    retention: ram >= 48 ? 90 : 15,
  }
}
export function profile(dir, resume = 0) {
  const read = (p, ...args) => {
    try {
      return execFileSync(p, args, { encoding: 'utf8', timeout: 1200 }).trim()
    } catch {
      return ''
    }
  }
  const disk = statfsSync(dir)
  const apple = process.platform === 'darwin' && process.arch === 'arm64'
  return device(
    totalmem() / 2 ** 30,
    apple ? read('/usr/bin/sw_vers', '-productVersion') : '',
    (disk.bavail * disk.bsize + resume) / 2 ** 30,
    apple
      ? Number(read('/usr/bin/memory_pressure', '-Q').match(/free percentage: (\d+)/)?.[1] ?? 0)
      : 0,
    apple && /CPU_Speed_Limit\s*=\s*(?!100\b)\d+/.test(read('/usr/bin/pmset', '-g', 'therm')),
    apple,
  )
}
export function bootstrap(home) {
  const bin = join(home, archive),
    uv = join(bin, 'uv')
  const env = { PATH: bin + ':/usr/bin:/bin', HOME: process.env.HOME, UV_NO_CONFIG: '1' }
  let child
  function run(cmd, args, timeout = 120000) {
    return new Promise((resolve, reject) => {
      const p = (child = spawn(cmd, args, { env, detached: true, stdio: 'ignore' }))
      const timer = setTimeout(stop, timeout)
      p.once('error', reject)
      p.once('close', (code) => {
        clearTimeout(timer)
        child = null
        code === 0
          ? resolve()
          : reject(Error('Setup interrupted. Check available storage and connection, then resume.'))
      })
    })
  }
  function stop() {
    if (child?.pid)
      try {
        process.kill(-child.pid, 'SIGTERM')
      } catch {}
  }
  async function install() {
    mkdirSync(home, { recursive: true, mode: 0o700 })
    const digest = '3996850e6d85e60b0142b40af4bd984822d65f736b52209921c47312450685cb'
    if (!match(uv, digest)) {
      const file = join(home, 'uv.tgz')
      try {
        await run('/usr/bin/curl', [
          '-q',
          '-fsSL',
          '--proto',
          '=https',
          '--proto-redir',
          '=https',
          '--retry',
          '2',
          '-o',
          file,
          'https://github.com/astral-sh/uv/releases/download/0.13.6/' + archive + '.tar.gz',
        ])
        if (!match(file, '60fbd5c8a1ed681845eea28d9d622fcde03c51e91a43465b64a1e17db1ed3472'))
          throw Error('Runtime archive checksum mismatch.')
        await run('/usr/bin/tar', ['xzf', file, '-C', home, archive + '/uv'])
        if (!match(uv, digest)) throw Error('Runtime checksum mismatch.')
      } finally {
        rmSync(file, { force: true })
      }
    }
    await run(
      uv,
      [
        'run',
        '--no-project',
        '--managed-python',
        '--python',
        '3.12.16',
        '--no-config',
        'learning/install.py',
        home,
      ],
      7200000,
    )
  }
  return { install, stop }
}
