type Kind = 'file' | 'cover';

interface FileRule {
  kind: Kind;
  /** Checks the first bytes. The name and the browser's word prove nothing. */
  matches: (head: Buffer) => boolean;
}

const startsWith = (...bytes: number[]) => (head: Buffer) => bytes.every((byte, i) => head[i] === byte);
const zip = startsWith(0x50, 0x4b, 0x03, 0x04);

const RULES: Record<string, FileRule> = {
  'application/pdf': { kind: 'file', matches: (head) => head.toString('latin1', 0, 5) === '%PDF-' },
  'application/zip': { kind: 'file', matches: zip },
  'application/epub+zip': { kind: 'file', matches: zip },
  'image/png': { kind: 'cover', matches: startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) },
  'image/jpeg': { kind: 'cover', matches: startsWith(0xff, 0xd8, 0xff) },
  'image/webp': {
    kind: 'cover',
    matches: (head) => head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP',
  },
};

const MB = 1024 * 1024;
export const MAX_BYTES: Record<Kind, number> = { file: 100 * MB, cover: 5 * MB };

export const typesFor = (kind: Kind): string[] =>
  Object.entries(RULES).flatMap(([type, rule]) => (rule.kind === kind ? [type] : []));

export const looksLike = (contentType: string, head: Buffer): boolean => RULES[contentType]?.matches(head) ?? false;
