// Excalidraw loads its fonts from this server, so they are copied out of its package after every install.
import { cpSync } from "node:fs";
const at = (p) => new URL(`../${p}`, import.meta.url);
cpSync(at("node_modules/@excalidraw/excalidraw/dist/prod/fonts"), at("public/fonts"), { recursive: true });
