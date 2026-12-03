#!/usr/bin/env node

import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { existsSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const PACKAGE_ROOT = resolve(__dirname, '..');
const SERVER_ENTRY = resolve(PACKAGE_ROOT, 'server', 'dist', 'index.js');
const CLIENT_DIST = resolve(PACKAGE_ROOT, 'client', 'dist');

const DEFAULT_PORT = 3001;

function printHelp() {
  console.log(`
  Loupe - Visual bug capture and BEADS issue creation tool

  Usage:
    loupe start [options]    Start the production server
    loupe --help             Show this help message

  Options:
    --port <number>          Port to listen on (default: ${DEFAULT_PORT})
    --open                   Open browser after starting

  Examples:
    loupe start              Start server on port ${DEFAULT_PORT}
    loupe start --port 3002  Start server on port 3002
    loupe start --open       Start server and open browser
`);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const parsed = {
    command: null,
    port: DEFAULT_PORT,
    open: false,
    help: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '--help' || arg === '-h') {
      parsed.help = true;
    } else if (arg === '--open') {
      parsed.open = true;
    } else if (arg === '--port') {
      const next = args[i + 1];
      if (next === undefined || next.startsWith('--')) {
        console.error('Error: --port requires a number argument');
        process.exit(1);
      }
      const port = Number(next);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        console.error(`Error: Invalid port number: ${next}`);
        process.exit(1);
      }
      parsed.port = port;
      i++; // skip next arg
    } else if (arg === 'start') {
      parsed.command = 'start';
    } else {
      console.error(`Error: Unknown argument: ${arg}`);
      printHelp();
      process.exit(1);
    }
  }

  return parsed;
}

async function openBrowser(url) {
  const { platform } = process;
  let command;

  if (platform === 'darwin') {
    command = `open "${url}"`;
  } else if (platform === 'win32') {
    command = `start "" "${url}"`;
  } else {
    // Linux and others
    command = `xdg-open "${url}"`;
  }

  try {
    const { exec } = await import('child_process');
    exec(command, (err) => {
      if (err) {
        console.log(`Could not open browser automatically. Visit: ${url}`);
      }
    });
  } catch {
    console.log(`Could not open browser automatically. Visit: ${url}`);
  }
}

async function startServer(parsed) {
  // Verify build artifacts exist
  if (!existsSync(SERVER_ENTRY)) {
    console.error(
      'Error: Server build not found. Run "npm run build" first.'
    );
    console.error(`  Expected: ${SERVER_ENTRY}`);
    process.exit(1);
  }

  if (!existsSync(CLIENT_DIST)) {
    console.error(
      'Error: Client build not found. Run "npm run build" first.'
    );
    console.error(`  Expected: ${CLIENT_DIST}`);
    process.exit(1);
  }

  // Set environment for production
  process.env.NODE_ENV = 'production';
  process.env.PORT = String(parsed.port);
  // `cd project && loupe start` opens that project (lo-imft). Only this explicit
  // launch asks for it — dev hot-restarts must keep the user's chosen workspace (lo-ffsn).
  process.env.LOUPE_OPEN_CWD = '1';

  const url = `http://localhost:${parsed.port}`;

  // Import and start the server
  await import(SERVER_ENTRY);

  if (parsed.open) {
    // Small delay to let the server bind
    setTimeout(() => openBrowser(url), 500);
  }
}

// --- Main ---

const parsed = parseArgs(process.argv);

if (parsed.help) {
  printHelp();
  process.exit(0);
}

if (!parsed.command) {
  console.error('Error: No command specified. Use "loupe start" to run.');
  printHelp();
  process.exit(1);
}

if (parsed.command === 'start') {
  startServer(parsed).catch((err) => {
    console.error('Failed to start Loupe server:', err.message);
    process.exit(1);
  });
}
