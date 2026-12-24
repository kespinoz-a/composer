// esbuild inlines the file, so the built script needs no font beside it.
declare module "*.woff2" {
  const bytes: Uint8Array;
  export default bytes;
}
