import test from "node:test";
import assert from "node:assert/strict";
import {validCapability,configurableCapabilities,TECHNICAL_MODULES} from "../src/lib/operational-capabilities.ts";
test("funciones fijas; Gerencia nunca delega control técnico del servicio",()=>{
 const all=configurableCapabilities(true),delegable=configurableCapabilities(false);
 assert.ok(all.includes("service:administrar"));assert.ok(all.includes("document_config:administrar"));assert.ok(delegable.includes("users:administrar"));assert.ok(delegable.includes("extraordinary:autorizar"));
 assert.ok(delegable.every(p=>!TECHNICAL_MODULES.has(p.split(":")[0])));
 assert.equal(validCapability("materials:crear"),true);assert.equal(validCapability("materials:autorizar"),false);assert.equal(validCapability("users:root"),false);assert.equal(validCapability("inventado:crear"),false);
});
