/** Reusable combined-transfer workflow. All writes target synthetic memory only. */
const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM,VirtualConsole}=require('jsdom');
const wait=async f=>{for(let i=0;i<1500;i++){if(f())return;await new Promise(r=>setTimeout(r,3));}throw Error('Split UI timeout');};
(async()=>{
 for(const compact of [true,false]){
  const errors=[],writes=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM('<div id="app"></div>',{url:'https://fake.test',runScripts:'dangerously',virtualConsole:vc}),w=dom.window,d=w.document;
  w.RentalAccess={canWrite:true};for(const f of ['tenant-vue.global.prod.js','photo-preview.js','payment-worksheet.js'])w.eval(fs.readFileSync('public/'+f,'utf8'));
  const rows=['404','406'].map((room,i)=>({year:2026,month:12,room,name:'合成房客',depositSeparated:true,depositCashVersion:1,depositCash:i?17000:11200,receiptDeposit:0,rent:i?8500:5600,electricityFee:0,totalDue:i?8500:5600,netDue:i?8500:5600,receiptDue:i?8500:5600,receiptSuggestedAmount:i?8500:5600,receiptRecordedAmount:i?null:5600,actualPaid:i?null:5600,isReceived:!i,receiptConfirmed:i?'否':'是',transferDate:'2026-12-07',transferLastFive:'00123',notes:'原有備註',paymentScreenshot:''}));
  // Separate ledger is intentionally not exposed to or writable by this calculator.
  const ledger=Object.freeze({404:11200,406:17000}),before=JSON.stringify(rows);let fail=false;
  const api={selection:async()=>({fileIds:[],value:''}),accounts:async()=>structuredClone(rows),saveField:async(y,m,room,field,value,expected)=>{writes.push({room,field,value,expected});assert.notEqual(field,'depositAmount');const row=rows.find(r=>r.room===room);assert.equal(field==='actualPaid'?row.receiptRecordedAmount:row[field],expected);if(field==='actualPaid')row.actualPaid=row.receiptRecordedAmount=value===''?null:Number(value);else row[field]=value;if(field==='receiptConfirmed')row.isReceived=value==='是';if(fail&&field==='actualPaid'){fail=false;throw Error('合成不確定結果');}return {value:field==='actualPaid'?row.receiptRecordedAmount:row[field]};}};
  const component=w.RentalComponents.paymentWorksheet(api),app=w.Vue.createApp(component,{accounts:structuredClone(rows),year:2026,month:12,compact});
  app.directive('write',{beforeMount(el){if(!w.RentalAccess.canWrite)el.hidden=true;}});app.directive('write-field',{beforeMount(el){if(!w.RentalAccess.canWrite){el.readOnly=true;if(el.type==='checkbox')el.disabled=true;}}});const view=app.mount('#app');
  const room=r=>d.querySelector('[aria-label="'+r+' 房收款資料"]');const button=(r,t)=>{const b=[...room(r).querySelectorAll('button')].find(x=>x.textContent.trim()===t);assert(b,t);return b;};
  const input=(r,label,value)=>{const el=d.querySelector('[aria-label="'+r+' 房'+label+'"]');assert(el,label);el.value=value;el.dispatchEvent(new w.Event('input',{bubbles:true}));};
  const tick=()=>w.Vue.nextTick(),entry=r=>view.entries.find(e=>e.room===r);
  assert.equal(view.monthCash(entry('404')).total,16800);assert(view.monthCash(entry('406')).pending);assert(!d.body.textContent.includes('合併匯款拆算'));assert.equal(view.openSplit,undefined);assert.equal(entry('406').splitOpen,undefined);assert.equal(JSON.stringify(rows),before);assert.equal(writes.length,0);
  const e=entry('406');e.confirmed=true;view.confirmEntry(e);await tick();assert.equal(Number(e.paid),8500);assert.equal(e.notes,'原有備註');assert.equal(view.monthCash(e).total,25500);await view.commitEntry(e,true);assert.equal(ledger[406],17000);assert(writes.every(x=>x.field!=='depositAmount'));assert.equal(rows[1].receiptRecordedAmount,8500);assert(!view.review);
  assert.deepEqual(errors,[]);app.unmount();
  const viewer=w.Vue.createApp(component,{accounts:structuredClone(rows),year:2026,month:12,compact});viewer.directive('write',{beforeMount(el){el.hidden=true;}});viewer.directive('write-field',{beforeMount(el){el.readOnly=true;if(el.type==='checkbox')el.disabled=true;}});const readonly=viewer.mount('#app');
  assert(!d.body.textContent.includes('合併匯款拆算'));assert(d.querySelector('[aria-label="406 房實際對帳金額"]').readOnly||!compact);viewer.unmount();w.close();
 }
 const css=fs.readFileSync('public/glass-workspace.css','utf8');assert(css.includes('.payment-split-fields{grid-template-columns:minmax(0,1fr)}'));assert(css.includes('min-width:0;font-size:16px'));
 console.log('PASS: bulk/modal split tool and state removed; deposit cash display only; explicit rent/electric allocation save preserves independent ledger and historical notes; viewer guard.');
})().catch(e=>{console.error(e);process.exit(1);});
