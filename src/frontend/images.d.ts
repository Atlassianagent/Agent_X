// The native UI bundler emits local imports as resource URLs.
declare module '*.svg' {
  const url: string;
  export default url;
}
