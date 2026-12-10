import test from "node:test";
import assert from "node:assert/strict";
import {isAllowedEmailRecipient,isSmtpDeliveryEnabled,smtpRecipients} from "../src/lib/email-recipient-policy.ts";

test("lista blanca: dominio exacto y único Gmail autorizado",()=>{
 for(const email of [" operaciones@alemsi.cl ","NOMBRE@ALEMSI.CL"," ALE973@gmail.com "]) assert.equal(isAllowedEmailRecipient(email),true,email);
 for(const email of ["otro@gmail.com","ale973+qa@gmail.com","ale973@gmail.com.cl","control@sii.cl","control@correo.sii.cl","ventas@sub.alemsi.cl","ventas@alemsi.cl.example.com","ventas@malemsi.cl","x@@alemsi.cl","a@alemsi.cl\r\nBcc: fiscal@sii.cl"]) assert.equal(isAllowedEmailRecipient(email),false,email);
});

test("QA no entrega a ningún destinatario incluso con lista válida",()=>{
 assert.equal(isSmtpDeliveryEnabled({}),false);
 assert.equal(isSmtpDeliveryEnabled({VERCEL_ENV:"preview"}),false);
 assert.equal(isSmtpDeliveryEnabled({VERCEL_ENV:"development"}),false);
 assert.equal(isSmtpDeliveryEnabled({VERCEL_ENV:"production",ALEMSI_SMTP_DISABLE:"1"}),false);
 assert.equal(isSmtpDeliveryEnabled({VERCEL_ENV:"production"}),true);
});

test("TO y CC se validan juntos; no se elimina silenciosamente al destinatario prohibido",()=>{
 const result=smtpRecipients({to:[" OPERACIONES@ALEMSI.CL ","operaciones@alemsi.cl"],cc:["ale973@gmail.com","control@sii.cl"]});
 assert.deepEqual(result.to,["operaciones@alemsi.cl"]);
 assert.deepEqual(result.cc,["ale973@gmail.com","control@sii.cl"]);
 assert.deepEqual(result.blockedRecipients,["control@sii.cl"]);
 assert.equal(smtpRecipients({to:["operaciones@alemsi.cl"],cc:["malformada"]}).invalid,true);
});

 test("QA-R01 no puede usar el transporte aunque el dominio esté permitido",async()=>{const {isQaReceiptMessage}=await import("../src/lib/email-recipient-policy.ts");assert.equal(isQaReceiptMessage("Guía QA-R01-A"),true);assert.equal(isQaReceiptMessage("Factura oficial"),false);});
