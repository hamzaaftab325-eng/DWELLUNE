import assert from 'node:assert/strict';
import console from 'node:console';
import {createRequire} from 'node:module';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL,URL} from 'node:url';
import net from 'node:net';
const app=createRequire(new URL('../package.json',import.meta.url)),ts=app('typescript'),nodemailer=app('nodemailer');
const root=await mkdtemp(join(tmpdir(),'dw-smtp-fault-'));
try{
 for(const name of ['notification-template','notification-provider']){
 let code=await readFile(new URL('../lib/'+name+'.ts',import.meta.url),'utf8');
 code=code.replace('import "server-only";','').replace('"./notification-template"','"./notification-template.mjs"').replace('from "nodemailer"','from '+JSON.stringify(pathToFileURL(app.resolve('nodemailer')).href));
 await writeFile(join(root,name+'.mjs'),ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
 }
 const {sampleNotificationSummary}=await import(pathToFileURL(join(root,'notification-template.mjs')).href);
 const {sendNotification}=await import(pathToFileURL(join(root,'notification-provider.mjs')).href);
 const cfg={user:'qa.sender@gmail.com',password:'a'.repeat(16),recipient:'inbox@example.invalid'};
 const mail={id:'phase15-fault',event:'placed',recipient:cfg.recipient,sender_email:cfg.user,sender_name:'QA',reply_to:'',footer:'Synthetic only',order_reference:'DL-QA-FAULT',total_minor:125000,order_summary:sampleNotificationSummary};
 for(const mode of ['temp','permanent','disconnect','accepted']){
  let delivered=0;
  const server=net.createServer(sock=>{
   sock.write('220 QA fixture SMTP\r\n');let buffer='',data=false;
   sock.on('data',chunk=>{
    buffer+=chunk.toString();
    while(buffer.includes('\r\n')){
     const i=buffer.indexOf('\r\n'),line=buffer.slice(0,i);buffer=buffer.slice(i+2);
     if(data){if(line==='.') {data=false;delivered++;if(mode==='disconnect')sock.destroy();else sock.write('250 2.0.0 local accepted\r\n')}continue;}
     if(/^(EHLO|HELO)/i.test(line))sock.write('250 QA fixture\r\n');
     else if(/^MAIL FROM/i.test(line))sock.write('250 OK\r\n');
     else if(/^RCPT TO/i.test(line))sock.write(mode==='temp'?'451 4.3.0 temporary\r\n':mode==='permanent'?'550 5.1.1 rejected\r\n':'250 OK\r\n');
     else if(line==='DATA'){data=true;sock.write('354 End with dot\r\n')}
     else if(line==='QUIT'){sock.end('221 Bye\r\n')}
     else sock.write('250 OK\r\n');
    }
   });
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const transport=nodemailer.createTransport({host:'127.0.0.1',port:server.address().port,secure:false,ignoreTLS:true,socketTimeout:3000,connectionTimeout:3000});
  try{const result=await sendNotification(mail,cfg,transport);
  assert.equal(result.retry,mode==='temp');assert.equal(Boolean(result.accepted),mode==='accepted');assert.equal(delivered,mode==='disconnect'||mode==='accepted'?1:0);
  console.log('PASS actual local SMTP protocol '+mode+' retry='+result.retry+' accepted='+Boolean(result.accepted)+' DATA='+delivered);
  }finally{transport.close();await new Promise(r=>server.close(r))}
 }
 console.log('SMTP_FAULT_PASS 4 scenarios, no external connection');
}finally{await rm(root,{recursive:true,force:true})}
