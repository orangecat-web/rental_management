/** Mount the real workspace and editor with synthetic source/snapshot disagreement. */
const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM,VirtualConsole}=require('jsdom');
const wait=async f=>{for(let i=0;i<1000;i++){if(f())return;await new Promise(r=>setTimeout(r,5));}throw Error('Renewal list timeout');};
(async()=>{
 const html=fs.readFileSync('public/index.html','utf8'),scripts=[...html.matchAll(/<script[^>]+src="([^"]+)"[^>]*><\/script>/g)].map(m=>m[1]),errors=[],calls=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(html.replace(/<script[^>]+src=[^>]+><\/script>/g,''),{url:'https://fake.test/?view=rooms',runScripts:'outside-only',virtualConsole:vc}),w=dom.window,d=w.document;
 const NativeDate=w.Date;w.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:['2026-12-05T04:00:00Z']));}static now(){return new NativeDate('2026-12-05T04:00:00Z').getTime();}};
 const snapshot={vacant:false,name:'合成房客',rent:9500,startDate:'2025-12-01',endDate:'2026-11-30',phone:'0900000000'};
 let row={room:'503',version:'v1',name:'合成房客',identity:'學生',rentSubsidy:'有',rent:9500,startDate:'2025-12-01',endDate:'2026-11-30',contractKind:'續約',roomType:'套房',phone:'0900000000',contractLinks:[],emergencyContacts:[],occupancy:{...snapshot}};
 w.Storage.prototype.setItem=()=>{throw Error('Private data must stay in memory');};
 w.fetch=async(url,options)=>{
 if(url==='/api/session')return {ok:true,json:async()=>({ok:true,data:{authenticated:true,canWrite:true,role:'manager',email:'fake@example.test',provider:'sites'}})};
 const c=JSON.parse(options.body);calls.push(c);let data;
 if(c.action==='getWorkspaceLogo')data={version:'',dataUrl:''};
 else if(c.action==='getRentalProperties')data={revision:0,workspaceName:'合成工作區',items:[{id:'default',name:'合成房產',archived:false}]};
 else if(c.action==='getRoomSetupState')data={confirmed:true,rooms:[],count:1};
 else if(c.action==='getTenantData')data=[row];
 else if(c.action==='getAvailableBillingYears')data=[2026];
 else if(c.action==='getAvailableBillingMonths')data=[12];
 else if(c.action==='getMonthlyAccounts')data=[{year:c.args[0],month:c.args[1],room:'503',netDue:9500,isReceived:false,receiptDeposit:0}];
 else if(c.action==='saveTenantChanges'){assert.equal(c.args[0],'503');assert.equal(c.args[2],row.version);Object.assign(row,c.args[1]);row.version='v2';data=row;}
 else throw Error('Unexpected '+c.action);
 return {ok:true,status:200,headers:{get:()=> 'application/json'},json:async()=>JSON.parse(JSON.stringify({ok:true,data}))};};
 try{
 for(const script of scripts)w.eval(fs.readFileSync('public/'+script,'utf8'));
 await wait(()=>d.querySelector('#app')._vnode?.component);const vm=d.querySelector('#app')._vnode.component.proxy;
 await wait(()=>vm.loaded);assert(d.querySelector('.room-card').textContent.includes('已到期'));
 d.querySelector('.room-card').click();await wait(()=>d.querySelector('.tenant-summary'));
 [...d.querySelectorAll('.tenant-footer button')].find(b=>b.textContent==='編輯房客').click();await w.Vue.nextTick();
 const end=d.querySelector('#tenant-503-endDate');end.value='2027-11-30';end.dispatchEvent(new w.Event('input',{bubbles:true}));await w.Vue.nextTick();
 [...d.querySelectorAll('.tenant-footer button')].find(b=>b.textContent==='儲存全部修改').click();await wait(()=>row.version==='v2'&&!vm.editorBusy);await w.Vue.nextTick();vm.closeTenant();await w.Vue.nextTick();
 assert(d.querySelector('.room-card').textContent.includes('2027-11-30'));assert(!d.querySelector('.room-card').textContent.includes('已到期'));assert.equal(vm.expiringRooms,0);
 await vm.loadOverview();assert.equal(vm.tenants[0].endDate,'2027-11-30');assert.equal(row.occupancy.endDate,'2026-11-30');
 const current=JSON.parse(JSON.stringify(row));
 row={...current,startDate:'2027-01-01',endDate:'2027-12-31',rent:10000};await vm.loadOverview();assert.equal(vm.tenants[0].endDate,'2026-11-30');assert.equal(vm.tenants[0].rent,9500);
 row={...current,name:'另一位合成房客'};await vm.loadOverview();assert.equal(vm.tenants[0].name,'合成房客');assert.equal(vm.tenants[0].endDate,'2026-11-30');
 row={...current,startDate:'2026-02-30'};await vm.loadOverview();assert.equal(vm.tenants[0].endDate,'2026-11-30');
 row={...current,endDate:'2024-01-01'};await vm.loadOverview();assert.equal(vm.tenants[0].endDate,'2026-11-30');
 row={...current,vacant:true,occupancy:{vacant:true,name:'',rent:0,startDate:'',endDate:''}};await vm.loadOverview();assert.equal(vm.tenants[0].endDate,'');assert(vm.tenants[0].vacant);
 row={...current,occupancy:undefined};await vm.loadOverview();assert.equal(vm.tenants[0].endDate,'2027-11-30');
 assert.equal(calls.filter(c=>!c.action.startsWith('get')).length,1);assert.equal(calls.find(c=>c.action==='saveTenantChanges').args[1].endDate,'2027-11-30');assert.deepEqual(errors,[]);
 console.log('PASS: actual editor save immediately refreshes renewal card/date/expiry count; reload preserves saved effective dates, future/different/vacant/invalid leases stay scoped, rent and occupancy snapshots unchanged, one explicit tenant save only.');
 }finally{w.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
