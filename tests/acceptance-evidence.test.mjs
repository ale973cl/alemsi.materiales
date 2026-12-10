import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classify,matrix} from './acceptance-d01-d18.mjs';
test('D01–D18 están presentes, sin duplicados',()=>assert.deepEqual(matrix.map(x=>x[0]),Array.from({length:18},(_,i)=>'D'+String(i+1).padStart(2,'0'))));
test('compilación, fixture y evidencia ausente no certifican Preview',()=>{
 assert.equal(classify(undefined,'ui,db'),'PENDIENTE_PREVIEW');
 assert.equal(classify({result:'approved',version:'abc1234'},'ui,db'),'EVIDENCIA_INCOMPLETA');
});
test('emulación o un solo teléfono no certifican D07',()=>{
 const e={result:'approved',version:'abc1234',role:'Operaciones',qaOrigin:'https://qa.example.invalid',observed:'Registro de prueba',proofs:{ui:'video',db:'audit',recovery:'paso documentado',androidChrome:'captura A',iphoneSafari:'captura I'},physicalDevices:{androidChrome:true,iphoneSafari:false}};
 const requires=matrix.find(x=>x[0]==='D07')[3];
 assert.equal(classify(e,requires),'EVIDENCIA_INCOMPLETA');
 e.physicalDevices.iphoneSafari=true;
 assert.equal(classify(e,requires),'APROBADO_PREVIEW_SEGUN_EVIDENCIA');
});
test('una falla con datos mínimos no se convierte en aprobación',()=>{
 assert.equal(classify({result:'failed',version:'abc1234',role:'Bodega',qaOrigin:'https://qa.example.invalid',observed:'Bloqueado por stock'},'ui,db'),'FALLIDO_PREVIEW');
});
