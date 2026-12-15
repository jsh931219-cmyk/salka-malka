// OCR 엔진과 한국어·영어 데이터를 public/으로 복사해, 외부 CDN 없이 앱에서 직접 내려줍니다.
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";

const target = "public/tesseract";
mkdirSync(target, { recursive: true });
copyFileSync("node_modules/tesseract.js/dist/worker.min.js", `${target}/worker.min.js`);
for (const file of readdirSync("node_modules/tesseract.js-core")) {
  if (file.endsWith("-lstm.wasm.js")) {
    copyFileSync(`node_modules/tesseract.js-core/${file}`, `${target}/${file}`);
  }
}
for (const lang of ["kor", "eng"]) {
  copyFileSync(
    `node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`,
    `${target}/${lang}.traineddata.gz`
  );
}
