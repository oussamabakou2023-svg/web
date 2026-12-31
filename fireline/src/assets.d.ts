/// <reference types="vite/client" />
declare module "*.glb?url&inline" {
  const src: string;
  export default src;
}
declare module "*.webp?inline" {
  const src: string;
  export default src;
}
declare module "*.mp3?inline" {
  const src: string;
  export default src;
}
