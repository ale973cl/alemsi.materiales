const normalizedRut=(value?:string|null)=>(value||"").toUpperCase().replace(/[^0-9K]/g,"");
const normalizedDocument=(value?:string|null)=>(value||"").trim().toUpperCase();
export function receiptDocumentCheck(
 issuer:string,expected:string|null|undefined,type:string,folio:string,
 known:ReadonlyArray<{issuer_rut?:string|null;document_type?:string|null;document_folio?:string|null}>) {
 const actual=normalizedRut(issuer), supplier=normalizedRut(expected);
 if(!supplier)return "missing-supplier" as const;
 if(!actual)return "missing-issuer" as const;
 if(actual!==supplier)return "wrong-supplier" as const;
 if(!normalizedDocument(folio))return "missing-folio" as const;
 return known.some(r=>normalizedRut(r.issuer_rut)===actual&&normalizedDocument(r.document_type)===normalizedDocument(type)&&normalizedDocument(r.document_folio)===normalizedDocument(folio))
 ? "duplicate" as const : null;
}
