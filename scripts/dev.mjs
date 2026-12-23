import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const children = [];

function start(name, cmd, args) {
  const child = spawn(cmd, args, {
    stdio: 'inherit',
    shell: isWin,
  });
  child.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });
  children.push(child);
  return child;
}

start('api', process.execPath, ['server/index.js']);
start('web', isWin ? 'npx.cmd' : 'npx', ['vite']);

function shutdown() {
  for (const child of children) {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
