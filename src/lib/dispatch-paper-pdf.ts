import {PDFDocument} from "pdf-lib";
import {detectReceiptMime} from "./receipt-file.ts";
import {PAPER_EVIDENCE_MAX_BYTES} from "./dispatch-paper-evidence.ts";
export async function validatePaperPdf(bytes:Uint8Array){
 if(!bytes.length||bytes.length>PAPER_EVIDENCE_MAX_BYTES)throw Error("Adjunta un PDF de hasta 4 MB.");
 if(detectReceiptMime(bytes)!=="application/pdf")throw Error("El archivo no corresponde a un PDF.");
 try{const document=await PDFDocument.load(bytes);if(!document.getPageCount())throw Error("empty")}catch{throw Error("El PDF está dañado, vacío o protegido. Digitaliza nuevamente.")}
}
