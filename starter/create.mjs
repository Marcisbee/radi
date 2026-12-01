#!/usr/bin/env node
import {
  chmod,
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  rmdir,
  writeFile,
} from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const help = `Usage: npm create radi@latest -- <directory> --template <spa|ssr|ssg|go>

Creates a starter without installing dependencies or overwriting existing files.
Requires Node.js 22 or newer. The Go starter also requires Go and Clang; see its README.`;

async function create() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    console.log(help);
    return;
  }
  const [directory, flag, template] = args;
  if (
    args.length !== 3 || flag !== '--template' ||
    !['spa', 'ssr', 'ssg', 'go'].includes(template) || directory.startsWith('-')
  ) {
    throw new Error(help);
  }
  const target = resolve(directory);
  await validateDestination(target);
  await writeTemplate(target, template);
  console.log(`Created ${template} starter in ${target}`);
  console.log(
    '\nNext: enter that directory, then run:\n  npm install\n  npm run dev',
  );
  if (template === 'go') {
    console.log(
      '\nRead README.md for the required Go/Clang environment first.',
    );
  }
}

async function validateDestination(target) {
  const stats = await lstat(target).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (stats === null) return null;
  if (
    stats.isSymbolicLink() || !stats.isDirectory() ||
    (await readdir(target)).length
  ) {
    throw new Error('Destination must be empty; no files were changed.');
  }
  return stats.mode & 0o777;
}

async function writeTemplate(target, template) {
  await mkdir(dirname(target), { recursive: true });
  const parent = await realpath(dirname(target));
  const destination = resolve(parent, basename(target));
  await validateDestination(destination);
  const staging = await mkdtemp(join(parent, '.radi-'));
  try {
    await populateTemplate(staging, basename(target), template);
    const mode = await validateDestination(destination);
    if (mode !== null) await rmdir(destination);
    await chmod(staging, mode ?? (0o777 & ~process.umask()));
    await rename(staging, destination);
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
}

async function populateTemplate(target, name, template) {
  const { version } = JSON.parse(
    await readFile(new URL('../package.json', import.meta.url)),
  );
  const source = fileURLToPath(
    new URL(`./templates/${template}/`, import.meta.url),
  );
  for (const entry of await readdir(source)) {
    await cp(resolve(source, entry), resolve(target, entry), {
      recursive: true,
      force: false,
      errorOnExist: true,
    });
  }
  await rename(resolve(target, 'gitignore'), resolve(target, '.gitignore'));
  const path = resolve(target, 'package.json');
  const pkg = JSON.parse(await readFile(path));
  pkg.name = name.toLowerCase().replace(/[^a-z0-9-]/g, '-') ||
    'radi-app';
  pkg.dependencies = { radi: version };
  await writeFile(path, JSON.stringify(pkg, null, 2) + '\n');
  if (template === 'go') {
    const mod = resolve(target, 'go.mod');
    await writeFile(
      mod,
      (await readFile(mod, 'utf8')).replace('RADI_VERSION', `v${version}`),
    );
  }
}

create().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
