import {readFileSync} from "node:fs";
import {defineConfig} from "vite";
import react from "@vitejs/plugin-react";

const dataFile = "@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz";

export default defineConfig({
 plugins: [react(), {
  name: "festapp-local-ocr-data",
  apply: "build",
  generateBundle() {
   this.emitFile({type: "asset", fileName: "ocr/fra.traineddata.gz", source: readFileSync(new URL("./node_modules/" + dataFile, import.meta.url))});
  },
 }],
 base: process.env.GITHUB_PAGES === 'true' ? '/Festapp/' : '/',
});
