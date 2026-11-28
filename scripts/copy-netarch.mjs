import { cp, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = resolve(root, 'netarch/public');
const destination = resolve(root, 'dist/netarch');

await mkdir(destination, { recursive: true });
await cp(source, destination, { recursive: true });

console.log('NetArch copied to dist/netarch');
