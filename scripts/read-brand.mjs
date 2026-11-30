import { readFile } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
const pdf = await getDocument({
  data: new Uint8Array(
    await readFile(
      "C:/Users/msaraiva/Downloads/LOPES_ManualdaMarca_12jun20.pdf",
    ),
  ),
  useSystemFonts: true,
}).promise;
for (let n = 1; n <= pdf.numPages; n++) {
  const page = await pdf.getPage(n);
  console.log(
    `\nPÁGINA ${n}\n${(await page.getTextContent()).items.map((i) => i.str).join(" ")}`,
  );
}
