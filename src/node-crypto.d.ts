// Test-only: the subset of Node's `node:crypto` that src/test-utils.ts uses. Declared here instead of
// adding @types/node, which would put every Node global into the library's own type program.
declare module "node:crypto" {
  interface Hash {
    update(data: string): Hash;
    copy(): Hash;
    digest(encoding: "hex"): string;
  }
  export function createHash(algorithm: "sha256"): Hash;
}
