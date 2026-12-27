/**
 * CPU and memory of a test run, over its whole process tree (runner, workers,
 * drivers, browsers), without the app container. One sampler process serves the
 * whole study, so its startup is never inside a measured run.
 */
const { spawn } = require('child_process');
const path = require('path');
const readline = require('readline');

async function startSampler() {
  const [file, ...args] = process.platform === 'win32'
    ? ['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'resource-sampler.ps1')]
    : ['sudo', 'bash', path.join(__dirname, 'resource-sampler.sh')];
  const child = spawn(file, args, { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const lines = readline.createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const reply = async () => {
    const { value, done } = await lines.next();
    if (done) throw new Error('The resource sampler stopped');
    return value;
  };
  if ((await reply()) !== 'ready') throw new Error('The resource sampler did not start');

  return {
    start: (pid) => child.stdin.write(`start ${pid}\n`),
    async stop() {
      child.stdin.write('stop\n');
      const result = JSON.parse(await reply());
      if (result.error) throw new Error(`Resource sampler: ${result.error}`);
      return result;
    },
    close: () => child.stdin.end(),
  };
}

module.exports = { startSampler };
