// Minimal Node typings for tests that read shipped files (the app itself has no @types/node).
declare module 'node:fs' {
  export function readdirSync(path: string): string[];
  export function readFileSync(path: string): ArrayLike<number> & ArrayBufferLike;
  export function statSync(path: string): { isDirectory(): boolean };
}
declare module 'node:path' {
  export function join(...p: string[]): string;
  export function relative(from: string, to: string): string;
  export function resolve(...p: string[]): string;
}
