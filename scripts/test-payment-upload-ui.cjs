const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const wait=async fn=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error('UI wait timed out');};
async function run(){
 const dom=new JSDOM('<main id="app"><uploader ref="u" :year="year" :month="month" room="401" :blocked="blocked" @uploaded="done=$event"/></main>',{url:'https://synthetic.test/',runScripts:'outside-only'}),w=dom.window,d=w.document;
 w.RentalAccess={canWrite:true};w.RentalPropertyContext={id:'default'};w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
 w.HTMLCanvasElement.prototype.getContext=()=>({fillRect(){},drawImage(){}});
 const webp='data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/vz0AAA=';
 let closed=0;w.createImageBitmap=async()=>({width:3200,height:2400,close(){closed++;}});w.HTMLCanvasElement.prototype.toDataURL=()=>webp;
 const calls=[],writes=[];let result=null,fail=false,pending=false;
 const api={uploadEnabled:{value:true},uploadState:async(y,m,r,id)=>{calls.push([y,m,r,id]);return {version:'v'.repeat(43),selection:{fileIds:result?['new-image']:[],value:result?'https://drive.google.com/file/d/new-image/view':''},pending,operation:result?{status:'COMPLETE',requestId:result.requestId,fileIds:['new-image']}:{status:'NONE'}};},uploadPhotos:async(...args)=>{writes.push(args);result={requestId:args[5],version:'z'.repeat(43),selection:{fileIds:['new-image'],value:'https://drive.google.com/file/d/new-image/view'},pending:false,operation:{status:'COMPLETE'}};if(fail)throw Error('SYNTHETIC LOST RESPONSE');return result;}};
 for(const f of ['tenant-vue.global.prod.js','payment-photo-upload.js'])w.eval(fs.readFileSync('public/'+f,'utf8'));
 const app=w.Vue.createApp({components:{Uploader:w.RentalComponents.paymentPhotoUpload(api)},setup(){return{year:w.Vue.ref(2026),month:w.Vue.ref(12),blocked:w.Vue.ref(false),done:w.Vue.ref(null)}}}),view=app.mount('#app'),u=()=>view.$refs.u,tick=()=>w.Vue.nextTick();
 await u().open();await tick();assert(u().ready);assert(d.querySelector('dialog').open);assert.equal(writes.length,0);
 await u().choose({target:{files:[{type:'image/jpeg',size:2000000}],value:'x'}});await tick();assert.equal(u().images.length,1);assert.equal(closed,1);assert(d.querySelector('figure img').src.startsWith('data:image/webp'));assert(!d.querySelector('[data-payment-upload-confirm]').disabled);assert.equal(writes.length,0,'Selecting/compressing is not upload');
 await u().confirm();await tick();assert.equal(writes.length,1);assert.deepEqual(writes[0].slice(0,3),[2026,12,'401']);assert.equal(writes[0][3][0],webp);assert.equal(view.done.requestId,writes[0][5]);assert.equal(u().images.length,0);assert(!d.querySelector('dialog').open);
 result=null;view.done=null;fail=true;await u().open();await u().choose({target:{files:[{type:'image/png',size:100}],value:''}});await u().confirm();assert(u().uncertain);assert.equal(u().images.length,1);assert.equal(writes.length,2);await u().confirm();u().close();assert(u().opened);assert.equal(writes.length,2,'Uncertain writes cannot retry or discard evidence');await u().readBack();await tick();assert(!u().uncertain);assert(view.done);assert.equal(writes.length,2);assert.equal(u().images.length,0);
 result=null;fail=false;await u().open();await u().choose({target:{files:Array(4).fill({type:'image/jpeg',size:100}),value:''}});assert.equal(u().images.length,0);assert(u().message.includes('最多三張'));await u().choose({target:{files:[{type:'image/heic',size:100}],value:''}});assert.equal(u().images.length,0);assert(u().message.includes('HEIC'));
 await u().choose({target:{files:[{type:'image/jpeg',size:100}],value:''}});w.RentalAccess.canWrite=false;await u().confirm();assert.equal(writes.length,2);w.RentalAccess.canWrite=true;
 view.month=11;await tick();assert(!u().ready);await u().confirm();assert.equal(writes.length,2);u().close();await tick();
 view.month=12;await tick();pending=true;await u().open();assert(u().uncertain);assert(!u().ready);await u().confirm();assert.equal(writes.length,2);
 app.unmount();w.close();
 const css=fs.readFileSync('public/glass-workspace.css','utf8');assert(css.includes('.payment-upload-content{min-height:0;overflow:auto'));assert(css.includes('.payment-upload-dialog>footer'));assert(css.includes('env(safe-area-inset-bottom)'));
 console.log('PASS: actual Vue upload preview/compression; explicit room/month confirmation; zero pre-confirm uploads; no money/date inference; image caps/HEIC/role/stale scope; lost response keeps drafts with manual readback and no retry; fixed mobile confirmation footer.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
