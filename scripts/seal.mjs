import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes, pbkdf2Sync, createCipheriv } from 'node:crypto';

const [input, destination] = process.argv.slice(2);
const { NOTEBOOK_PIN: pin, NOTEBOOK_SEED: seed } = process.env;
if (!input || !destination || !pin || !seed || Buffer.from(seed, 'base64url').length !== 32) {
  throw new Error('Provide the private JSON and output path, plus NOTEBOOK_PIN and a 32-byte base64url NOTEBOOK_SEED.');
}
const plaintext = await readFile(input);
const notebook = JSON.parse(plaintext);
if (!notebook.title || !Array.isArray(notebook.sections) || !notebook.sections.length) {
  throw new Error('Expected a notebook with a title and sections.');
}
const iterations = 600000;
const salt = randomBytes(16);
const iv = randomBytes(12);
const key = pbkdf2Sync(seed + ':' + pin, salt, iterations, 32, 'sha256');
const cipher = createCipheriv('aes-256-gcm', key, iv);
const bytes = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
const envelope = {version: 1, iterations, salt: salt.toString('base64'), iv: iv.toString('base64'), data: bytes.toString('base64')};
await writeFile(destination, JSON.stringify(envelope) + '\n');
