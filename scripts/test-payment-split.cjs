/** Reusable combined-transfer workflow. All writes target synthetic memory only. */
const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM,VirtualConsole}=require('jsdom');
const wait=async f=>{for(let i=0;i<1500;i++){if(f())return;await new Promise(r=>setTimeout(r,3));}throw Error('Split UI timeout');};
(async()=>{
 for(const compact of [true,false]){
  const errors=[],writes=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM('<div id="app"></div>',{url:'https://fake.test',runScripts:'dangerously',virtualConsole:vc}),w=dom.window,d=w.document;
  w.RentalAccess={canWrite:true};for(const f of ['tenant-vue.global.prod.js','photo-preview.js','payment-worksheet.js'])w.eval(fs.readFileSync('public/'+f,'utf8'));
  const rows=['404','406'].map((room,i)=>({year:2026,month:12,room,name:'合成房客',depositSeparated:true,receiptDeposit:0,rent:i?8500:5600,electricityFee:0,totalDue:i?8500:5600,netDue:i?8500:5600,receiptDue:i?8500:5600,receiptSuggestedAmount:i?8500:5600,receiptRecordedAmount:i?null:5600,actualPaid:i?null:5600,isReceived:!i,receiptConfirmed:i?'否':'是',transferDate:'2026-12-07',transferLastFive:'00123',notes:'原有備註',paymentScreenshot:''}));
  // Separate ledger is intentionally not exposed to or writable by this calculator.
  const ledger=Object.freeze({404:11200,406:17000}),before=JSON.stringify(rows);let fail=false;
  const api={selection:async()=>({fileIds:[],value:''}),accounts:async()=>structuredClone(rows),saveField:async(y,m,room,field,value,expected)=>{writes.push({room,field,value,expected});assert.notEqual(field,'depositAmount');const row=rows.find(r=>r.room===room);assert.equal(field==='actualPaid'?row.receiptRecordedAmount:row[field],expected);if(field==='actualPaid')row.actualPaid=row.receiptRecordedAmount=value===''?null:Number(value);else row[field]=value;if(field==='receiptConfirmed')row.isReceived=value==='是';if(fail&&field==='actualPaid'){fail=false;throw Error('合成不確定結果');}return {value:field==='actualPaid'?row.receiptRecordedAmount:row[field]};}};
  const component=w.RentalComponents.paymentWorksheet(api),app=w.Vue.createApp(component,{accounts:structuredClone(rows),year:2026,month:12,compact});
  app.directive('write',{beforeMount(el){if(!w.RentalAccess.canWrite)el.hidden=true;}});app.directive('write-field',{beforeMount(el){if(!w.RentalAccess.canWrite){el.readOnly=true;if(el.type==='checkbox')el.disabled=true;}}});const view=app.mount('#app');
  const room=r=>d.querySelector('[aria-label="'+r+' 房收款資料"]');const button=(r,t)=>{const b=[...room(r).querySelectorAll('button')].find(x=>x.textContent.trim()===t);assert(b,t);return b;};
  const input=(r,label,value)=>{const el=d.querySelector('[aria-label="'+r+' 房'+label+'"]');assert(el,label);el.value=value;el.dispatchEvent(new w.Event('input',{bubbles:true}));};
  const tick=()=>w.Vue.nextTick(),entry=r=>view.entries.find(e=>e.room===r);
  assert.equal(JSON.stringify(rows),before);assert(room('404').textContent.includes('本筆租金／電費分配金額'));assert(!d.querySelector('[aria-label="404 房押金"]'));
  button('404','合併匯款拆算').click();await tick();assert(view.dirty);assert.equal(entry('404').splitGross,'');assert.equal(entry('404').splitDeposit,'','Never infer the entire existing deposit or the overpayment');
  input('404','銀行匯款總額','16800');input('404','本筆匯款押金','11200');await tick();assert(room('404').textContent.includes('租金／電費分配額：NT$ 5,600'));assert.equal(writes.length,0);
  await view.saveAll();assert(view.status.includes('請先帶入或取消'));assert.equal(writes.length,0);assert(button('404','帶入本頁對帳金額').disabled);
  d.querySelector('[aria-label="404 房已核對押金拆分"]').click();await tick();button('404','帶入本頁對帳金額').click();await tick();assert.equal(entry('404').paid,'5600');assert.equal(view.cash(entry('404')).overpaid,0);assert.equal(writes.length,0);assert(entry('404').notes.includes('銀行匯款總額 16800 元 − 本筆押金 11200 元 ＝ 租金／電費分配額 5600 元'));assert(entry('404').notes.startsWith('原有備註\n'));
  await view.saveAll();await tick();assert.equal(rows[0].receiptRecordedAmount,5600);assert.equal(rows[0].transferLastFive,'00123');assert.deepEqual(writes.map(x=>x.field),['notes'],'An already-correct monthly allocation is never rewritten');
  // Repeating the same calculation does not duplicate audit notes or writes.
  const e404=entry('404');view.openSplit(e404);e404.splitGross='16800';e404.splitDeposit='11200';e404.splitChecked=true;view.applySplit(e404);await tick();assert(!view.dirty);assert.equal(e404.notes.split('\n').length,2);
  button('406','合併匯款拆算').click();await tick();input('406','銀行匯款總額','10');input('406','本筆匯款押金','11');await tick();assert(room('406').textContent.includes('不能超過'));assert(button('406','帶入本頁對帳金額').disabled);button('406','取消拆算').click();await tick();assert.equal(entry('406').paid,'');assert(!view.dirty);
  const e=entry('406');view.openSplit(e);e.splitGross='0';e.splitDeposit='0';e.splitChecked=true;view.applySplit(e);await tick();assert.equal(e.paid,'0');assert(!e.confirmed,'Calculator never confirms cash');view.resetAll();await tick();assert.equal(e.paid,'');assert(!view.dirty);
  // Integer-cent subtraction, explicit bounds, notes preflight and reset/discard.
  view.openSplit(e);for(const bad of ['',-1,'1.001','1e3','100000000.01']){e.splitGross=bad;e.splitDeposit='0';assert(view.splitResult(e).error);}
  e.splitGross='0.30';e.splitDeposit='0.10';assert.equal(view.splitResult(e).amount,0.2);e.splitChecked=true;e.notes='備'.repeat(2000);view.applySplit(e);assert.equal(e.paid,'');assert(e.splitOpen);assert(e.message.includes('2000'));view.resetAll();assert(!e.splitOpen);assert(!view.dirty);
  // Synthetic future combined receipt; neither total nor deposit comes from source balance.
  view.openSplit(e);e.splitGross='25500';e.splitDeposit='17000';e.splitChecked=true;view.applySplit(e);e.confirmed=true;await tick();assert.equal(e.paid,'8500');assert.equal(view.cash(e).overpaid,0);assert.equal(ledger[406],17000);assert.equal(ledger[404],11200);
  // A failed write blocks resubmission until explicit readback; no automatic retry.
  const count=writes.length;fail=true;await view.saveAll();assert(view.review);const stopped=writes.length;assert.equal(stopped,count+(compact?1:2));assert.equal(rows[1].receiptRecordedAmount,8500);await view.saveAll();assert.equal(writes.length,stopped);assert(e.notes.includes('25500'));await view.reconcile();assert(!view.review);await view.saveAll();assert.equal(rows[1].receiptRecordedAmount,8500);assert(rows[1].notes.includes('17000'));assert.equal(rows[1].isReceived,true);assert(!writes.some(x=>x.field==='depositAmount'));
  w.RentalAccess.canWrite=false;view.openSplit(e);assert(!e.splitOpen);e.splitOpen=true;e.splitGross='999';e.splitDeposit='0';e.splitChecked=true;view.applySplit(e);assert.equal(Number(e.paid),8500);await view.saveAll();assert(!writes.some(x=>x.value==='999'));e.splitOpen=false;
  assert.deepEqual(errors,[]);app.unmount();
  const viewer=w.Vue.createApp(component,{accounts:structuredClone(rows),year:2026,month:12,compact});viewer.directive('write',{beforeMount(el){el.hidden=true;}});viewer.directive('write-field',{beforeMount(el){el.readOnly=true;if(el.type==='checkbox')el.disabled=true;}});const readonly=viewer.mount('#app');
  const hiddenSplit=button('406','合併匯款拆算');assert(hiddenSplit.hidden);hiddenSplit.click();await tick();assert(!readonly.entries.find(x=>x.room==='406').splitOpen);assert(d.querySelector('[aria-label="406 房實際對帳金額"]').readOnly||!compact);viewer.unmount();w.close();
 }
 const css=fs.readFileSync('public/glass-workspace.css','utf8');assert(css.includes('.payment-split-fields{grid-template-columns:minmax(0,1fr)}'));assert(css.includes('min-width:0;font-size:16px'));
 console.log('PASS: bulk/modal explicit combined-transfer split; correct monthly allocation; independent deposits untouched; bank total preserved in notes; no inference or auto-confirm/save; zero/decimals/bounds; pending draft guard/cancel/reset; uncertainty no retry; viewer guard and responsive styles.');
})().catch(e=>{console.error(e);process.exit(1);});
