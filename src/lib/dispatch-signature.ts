import {PNG} from "pdf-lib/cjs/utils/png.js";
import {isDispatchSignatureInk} from "./dispatch-evidence.ts";

export class DispatchSignatureError extends Error {
 constructor(message="La firma de esta guía no es válida o no contiene un trazo visible.") {
  super(message);
  this.name="DispatchSignatureError";
 }
}

export function readDispatchSignature(value:string|null|undefined,{allowLegacyJpeg=false}:{allowLegacyJpeg?:boolean}={}):{mime:"png"|"jpeg";bytes:Buffer}{
 const signature=value??"";
 if(!signature||signature.length>2_800_000)throw new DispatchSignatureError();
 const match=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(signature);
 if(!match||match[2].length%4!==0)throw new DispatchSignatureError();
 const mime=match[1].toLowerCase() as "png"|"jpeg";
 const bytes=Buffer.from(match[2],"base64");
 if(mime==="jpeg"){
  // Preserve historical guide images; new canvas signatures must be validated PNG.
  if(!allowLegacyJpeg||bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)throw new DispatchSignatureError();
  return {mime,bytes};
 }
 // Bound the raster before decompression. The live canvas is 1200×650.
 if(bytes.length<33||bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a"||bytes.subarray(12,16).toString()!=="IHDR")throw new DispatchSignatureError();
 const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
 if(!width||!height||width>2048||height>2048)throw new DispatchSignatureError();
 try{
  const decoded=PNG.load(bytes);
  let ink=0;
  for(let pixel=0,i=0;i+2<decoded.rgbChannel.length;pixel++,i+=3){
   const rgb=decoded.rgbChannel;
   if(isDispatchSignatureInk(rgb[i],rgb[i+1],rgb[i+2],decoded.alphaChannel?.[pixel]??255)&&++ink>=8)return {mime,bytes};
  }
 }catch{}
 throw new DispatchSignatureError();
}
