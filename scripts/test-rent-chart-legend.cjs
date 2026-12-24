/** Mount actual report legends, computations and bars; fixtures never touch Google. */
const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM,VirtualConsole}=require('jsdom');
const wait=async f=>{for(let i=0;i<800;i++){if(f())return;await new Promise(r=>setTimeout(r,5));}throw Error('Legend UI timeout');};
(async()=>{
 const errors=[],calls=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));const dom=new JSDOM('<div id="app"></div>',{url:'https://synthetic.test',runScripts:'outside-only',virtualConsole:vc}),w=dom.window,d=w.document;
 const NativeDate=w.Date;w.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:['2026-12-09T04:00:00Z']));}static now(){return new NativeDate('2026-12-09T04:00:00Z').getTime();}};
 w.Storage.prototype.setItem=()=>{throw Error('Legend choice is memory only');};w.fetch=async(url,o)=>{const c=JSON.parse(o.body);calls.push(c);assert(c.action.startsWith('get'));let data;
 if(c.action==='getAvailableBillingYears')data=[2026];
 else if(c.action==='getAvailableBillingMonths')data=[2];
 else if(c.action==='getMonthlyAccounts')data=[{year:2026,month:2,room:'401',name:'合成房客',rent:10000,electricityFee:0,totalDue:10000,netDue:10000,effectivePaid:8000,creditApplied:0,arrears:0,unpaid:2000,overpaid:0,meter:null}];
 else if(c.action==='getXingwuCollectionReport')data={version:1,year:2026,signing:[],months:[],incomeMonths:[{month:2,rent:8000,deposit:10000,electricity:400,total:18400,unallocatedCash:0,unknownReceiptCount:0}]};
 else throw Error('Unexpected '+c.action);return {ok:true,status:200,headers:{get:()=> 'application/json'},json:async()=>({ok:true,data})};};
 for(const file of ['tenant-vue.global.prod.js','workspace-transport.js','report-data.js','report-charts.js'])w.eval(fs.readFileSync('public/'+file,'utf8'));w.RentalComponents={};w.eval(fs.readFileSync('public/rental-reports.js','utf8'));
 const app=w.Vue.createApp(w.RentalComponents.reports()),view=app.mount('#app');await wait(()=>!view.busy&&view.rentItems.length&&view.incomeItems[0]?.parts);await w.Vue.nextTick();
 try{
 const cards=d.querySelectorAll('.rent-chart-grid>article'),rent=cards[0],income=cards[1],buttons=root=>root.querySelectorAll('[role="group"] button'),fills=root=>root.querySelectorAll('.chart-vertical-fill'),tipFor=root=>d.getElementById(root.querySelector('[aria-describedby]')?.getAttribute('aria-describedby'));
 const before=JSON.stringify([view.rentItems,view.incomeItems,view.pieSummary]),readCount=calls.length;
 assert.equal(buttons(rent).length,2);assert.equal(buttons(income).length,3);assert([...buttons(rent),...buttons(income)].every(b=>b.getAttribute('aria-pressed')==='true'));assert.equal(fills(rent).length,2);assert.equal(fills(income).length,3);
 rent.querySelector('[data-column="0"]').click();await w.Vue.nextTick();assert(tipFor(rent));buttons(rent)[1].click();await w.Vue.nextTick();assert.equal(tipFor(rent),null);assert.equal(buttons(rent)[1].getAttribute('aria-pressed'),'false');assert.equal(fills(rent).length,1);assert.equal(fills(income).length,3);
 rent.querySelector('[data-column="0"]').click();await w.Vue.nextTick();assert(tipFor(rent).textContent.includes('顯示項目合計：8,000 元'));assert(!tipFor(rent).textContent.includes('2,000'));assert(!tipFor(rent).textContent.includes('未繳租金'));
 buttons(rent)[0].click();await w.Vue.nextTick();assert.equal(fills(rent).length,0);assert(rent.textContent.includes('請選擇至少一個項目'));assert.equal(rent.querySelector('[data-column]'),null);assert.equal(rent.querySelector('.chart-unknown'),null);assert(rent.querySelector('.chart-column-plot').getAttribute('aria-label').includes('項目已全部隱藏'));
 buttons(rent)[1].click();await w.Vue.nextTick();assert.equal(fills(rent).length,1);assert.equal(fills(rent)[0].style.background,'var(--chart-pending)');rent.querySelector('[data-column="0"]').click();await w.Vue.nextTick();assert(tipFor(rent).textContent.includes('2,000 元'));assert(!tipFor(rent).textContent.includes('8,000'));
 assert.equal(view.incomeItems[0].value,18400,'Cash chart includes confirmed independent deposits exactly once');assert.equal(view.collectionReport.incomeMonths[0].deposit,10000);assert.equal(view.collectionReport.incomeMonths[0].total,18400);assert(income.querySelector('h2').textContent.includes('押金'));assert.equal(fills(income)[1].style.bottom,'40%');assert.equal(fills(income)[2].style.bottom,'90%');
 income.querySelector('[data-column="0"]').click();await w.Vue.nextTick();assert(tipFor(income).textContent.includes('合計：18,400 元'));assert(tipFor(income).textContent.includes('押金'));assert(tipFor(income).textContent.includes('10,000'));
 buttons(income)[1].click();await w.Vue.nextTick();assert.equal(fills(income).length,2);income.querySelector('[data-column="0"]').click();await w.Vue.nextTick();assert(tipFor(income).textContent.includes('顯示項目合計：8,400 元'));assert(!tipFor(income).textContent.includes('押金'));
 buttons(income)[2].click();await w.Vue.nextTick();assert.equal(fills(income).length,1);income.querySelector('[data-column="0"]').click();await w.Vue.nextTick();assert(tipFor(income).textContent.includes('顯示項目合計：8,000 元'));assert(!tipFor(income).textContent.includes('電費'));
 buttons(income)[0].click();await w.Vue.nextTick();assert.equal(fills(income).length,0);assert(income.textContent.includes('請選擇至少一個項目'));assert(!income.innerHTML.includes('NaN'));
 buttons(income)[2].click();await w.Vue.nextTick();assert.equal(fills(income).length,1);assert.equal(fills(income)[0].style.bottom,'0%');income.querySelector('[data-column="0"]').click();await w.Vue.nextTick();assert(tipFor(income).textContent.includes('400 元'));assert(!tipFor(income).textContent.includes('租金'));
 assert.equal(JSON.stringify([view.rentItems,view.incomeItems,view.pieSummary]),before,'Legends cannot change original report totals or amounts');assert.equal(calls.length,readCount);assert.deepEqual(errors,[]);
 app.unmount();assert.equal(d.querySelector('[role="tooltip"]'),null);console.log('PASS: actual rent/income legend buttons, independent states/aria, filtering and stable colors, contiguous stack offsets, selected-only tooltips/sums, all-hidden/recovery, original totals preserved, no reads/writes/storage on toggles.');
 }finally{w.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
