/** Real source UI, fake Taipei clock and read-only synthetic server responses. */
const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM,VirtualConsole}=require('jsdom');
const wait=async f=>{for(let i=0;i<1000;i++){if(f())return;await new Promise(r=>setTimeout(r,5));}throw Error('Upcoming occupancy timeout');};
async function scenario(canWrite){
 const html=fs.readFileSync('public/index.html','utf8'),scripts=[...html.matchAll(/<script[^>]+src="([^"]+)"[^>]*><\/script>/g)].map(m=>m[1]),calls=[],errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(html.replace(/<script[^>]+src=[^>]+><\/script>/g,''),{url:'https://synthetic.test/?view=rooms',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc}),w=dom.window,d=w.document;
 const NativeDate=w.Date;let now='2026-12-09T15:59:00Z',fail=false;
 w.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[now]));}static now(){return new NativeDate(now).getTime();}};
 const row=()=>{const active=now>='2026-12-09T16:00:00Z';return {room:'406',name:'合成預約房客',version:'v1',contractKind:'新約',identity:'一般',rent:8500,initialReading:0,startDate:'2026-12-10',endDate:'2027-12-09',roomType:'套房',vacant:!active,phone:'0900000000',contractLinks:[],emergencyContacts:[],occupancy:active?{vacant:false,name:'合成預約房客',rent:8500,startDate:'2026-12-10',endDate:'2027-12-09'}:{vacant:true,name:'',rent:0,startDate:'',endDate:''}};};
 w.Storage.prototype.setItem=()=>{throw Error('No private persistence');};
 w.fetch=async(url,options)=>{
 if(url==='/api/session')return {ok:true,status:200,json:async()=>({ok:true,data:{authenticated:true,canWrite,role:canWrite?'manager':'viewer',email:'fake@example.test',provider:'sites'}})};
 const c=JSON.parse(options.body);calls.push(c);assert(c.action.startsWith('get'),'No automatic writes');let data;
 if(c.action==='getWorkspaceLogo')data={version:'',dataUrl:''};
 else if(c.action==='getRentalProperties')data={revision:0,workspaceName:'合成工作區',items:[{id:'default',name:'合成房產',archived:false}]};
 else if(c.action==='getRoomSetupState')data={confirmed:true,rooms:[],count:1};
 else if(c.action==='getTenantData'){if(fail)throw Error('Synthetic source unavailable');data=[row()];}
 else if(c.action==='getAvailableBillingYears')data=[2026];
 else if(c.action==='getAvailableBillingMonths')data=[12];
 else if(c.action==='getMonthlyAccounts')data=[];
 else throw Error('Unexpected read '+c.action);
 return {ok:true,status:200,headers:{get:()=> 'application/json'},json:async()=>JSON.parse(JSON.stringify({ok:true,data}))};};
 try{
 for(const script of scripts)w.eval(fs.readFileSync('public/'+script,'utf8'));
 await wait(()=>d.querySelector('#app')._vnode?.component);const vm=d.querySelector('#app')._vnode.component.proxy;
 await wait(()=>vm.loaded&&!vm.loading);const card=()=>d.querySelector('[aria-label="查看 406 房"]');
 assert(card().textContent.includes('預約入住'));assert(card().textContent.includes('合成預約房客'));assert(card().textContent.includes('2026-12-10'));assert(!card().textContent.includes('辦理入住'));assert.equal(vm.totalRent,0);assert(vm.tenants[0].vacant);
 vm.search='合成預約房客';await w.Vue.nextTick();assert(card());vm.roomFilter='reserved';await w.Vue.nextTick();assert.equal(vm.filteredRooms.length,1);vm.search='';vm.roomFilter='all';
 card().click();await wait(()=>d.querySelector('.tenant-summary'));assert(d.querySelector('.tenant-titlebar h2').textContent.includes('合成預約房客'));assert(d.querySelector('.tenant-occupancy').textContent.includes('待入住'));assert(d.querySelector('.tenant-body').textContent.includes('2026-12-10 起租'));
 assert(d.querySelector('.tenant-summary').textContent.includes('合成預約房客'));if(canWrite)vm.closeTenant();await w.Vue.nextTick();
 const old=JSON.parse(JSON.stringify(row()));assert.equal(w.RentalUpcomingLease({...old,startDate:'2026-02-30'}),null);assert.equal(w.RentalUpcomingLease({...old,name:''}),null);assert.equal(w.RentalUpcomingLease({...old,endDate:'2026-12-01'}),null);
 now='2026-12-09T16:00:01Z';const count=()=>calls.filter(c=>c.action==='getTenantData').length,before=count();
 vm.editorBusy=true;vm.refreshForDateChange();await w.Vue.nextTick();assert.equal(count(),before);assert(card().textContent.includes('預約入住'));
 vm.editorBusy=false;fail=true;const readsBeforeFailure=count();if(canWrite)vm.refreshForDateChange();else w.dispatchEvent(new w.Event('focus'));await wait(()=>count()>readsBeforeFailure&&!vm.loading&&!vm.editorBusy&&(canWrite?vm.status:d.querySelector('.tenant-body > .status')?.textContent||'').includes('讀取失敗'));assert(vm.tenants[0].vacant);assert(card().textContent.includes('預約入住'));
 fail=false;w.dispatchEvent(new w.Event('focus'));await wait(()=>!vm.loading&&!vm.tenants[0].vacant);await w.Vue.nextTick();assert(card().textContent.includes('出租中'));assert(!card().textContent.includes('預約入住'));assert.equal(vm.totalRent,8500);assert.equal(vm.tenants[0].upcomingLease,null);if(!canWrite)assert(d.querySelector('.tenant-occupancy').textContent.includes('出租中'),'Open readonly dialog must also refresh at midnight');
 const after=count();w.dispatchEvent(new w.Event('focus'));d.dispatchEvent(new w.Event('visibilitychange'));await w.Vue.nextTick();assert.equal(count(),after,'Same-day focus must not poll data');assert.deepEqual(errors,[]);
 }finally{w.close();}
}
(async()=>{await scenario(true);await scenario(false);console.log('PASS: manager/viewer future move-in cards and detail headers, saved-name search/reservation filter, Taipei-midnight source refresh, dirty guard, failed read retained/recovered, no same-day polling or writes, no premature rent/occupancy.');})().catch(e=>{console.error(e);process.exitCode=1;});
