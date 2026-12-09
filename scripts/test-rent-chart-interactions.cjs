/** Real Vue bars: same portalled hover/touch/keyboard behavior as line charts. */
const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM,VirtualConsole}=require('jsdom');
(async()=>{
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));const dom=new JSDOM('<div id="app"></div>',{url:'https://synthetic.test',runScripts:'outside-only',virtualConsole:vc}),w=dom.window,d=w.document;
 w.fetch=()=>{throw Error('Chart interaction must not make requests');};
 for(const f of ['tenant-vue.global.prod.js','report-charts.js'])w.eval(fs.readFileSync('public/'+f,'utf8'));
 const part=(label,value,offset=0)=>({label,value,offset,fill:'var(--chart)',color:'var(--chart)'});
 const rent=[{key:1,label:'1 月',value:10000,parts:[part('已結清租金',8000),part('未結清租金',2000,8000)],detail:'已結清 8,000／未結清 2,000'},{key:11,label:'11 月',value:null,parts:null,detail:'需核對房號：406；實收或分攤資料尚未完整'},{key:12,label:'12 月',value:0,parts:[part('已繳租金',0),part('未繳租金',0)],detail:'已繳 0／未繳 0'}];
 const income=[{key:1,label:'1 月',value:18500,parts:[part('租金',5000),part('押金',12000,5000),part('電費',1500,17000)],detail:'1 筆實收待核對'}];
 const app=w.Vue.createApp({components:{Bars:w.RentalReportCharts.bars},data:()=>({rent,income}),template:'<bars :items="rent" inspectable continuous grouped title="租金" unit="元"></bars><bars :items="income" inspectable continuous title="實收" unit="元"></bars><bars :items="rent" title="原單房用電" unit="度"></bars>'});const view=app.mount('#app');await w.Vue.nextTick();
 try{
 const roots=d.querySelectorAll('.vertical-chart'),r=roots[0],i=roots[1],tipFor=root=>d.getElementById(root.querySelector('[aria-describedby]')?.getAttribute('aria-describedby')),column=(root,index)=>root.querySelector('[data-column="'+index+'"]');
 column(r,0).dispatchEvent(new w.MouseEvent('mouseenter',{clientX:1000,clientY:740}));await w.Vue.nextTick();let tip=tipFor(r);assert(tip);for(const text of ['應收租金：10,000 元','已結清租金','8,000 元','未結清租金','2,000 元'])assert(tip.textContent.includes(text),text);assert(!r.contains(tip));assert.equal(tip.style.position,'fixed');assert(parseFloat(tip.style.left)>=12);assert(parseFloat(tip.style.left)+parseFloat(tip.style.width)<=w.innerWidth-12);
 const left=tip.style.left;column(r,0).dispatchEvent(new w.MouseEvent('mousemove',{clientX:100,clientY:200}));await w.Vue.nextTick();assert.notEqual(tip.style.left,left);
 column(r,1).click();await w.Vue.nextTick();tip=tipFor(r);assert(tip.textContent.includes('資料待補'));assert(tip.textContent.includes('406'));assert(!tip.textContent.includes('合計：0'));assert(!tip.textContent.includes('0 元'));
 w.matchMedia=()=>({matches:true});r.dispatchEvent(new w.MouseEvent('mouseleave'));await w.Vue.nextTick();assert(tipFor(r),'Touch must retain tapped data');delete w.matchMedia;
 column(r,1).focus();await w.Vue.nextTick();d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));await w.Vue.nextTick();assert.equal(d.activeElement,column(r,2));assert(tipFor(r).textContent.includes('應收租金：0 元'));d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await w.Vue.nextTick();assert.equal(tipFor(r),null);
 r.querySelectorAll('.chart-column-caption button')[1].click();await w.Vue.nextTick();assert(tipFor(r).textContent.includes('11 月'));
 column(i,0).dispatchEvent(new w.Event('pointerdown',{bubbles:true}));column(i,0).click();await w.Vue.nextTick();assert.equal(tipFor(r),null,'Touching another chart must close the previous tooltip');tip=tipFor(i);for(const text of ['合計：18,500 元','租金','5,000 元','押金','12,000 元','電費','1,500 元','1 筆實收待核對'])assert(tip.textContent.includes(text),text);
 assert.equal(roots[2].querySelector('[data-column]'),null,'Other power bars retain their original interaction');
 w.dispatchEvent(new w.Event('resize'));await w.Vue.nextTick();assert.equal(d.querySelector('[role="tooltip"]'),null);
 column(r,0).click();await w.Vue.nextTick();view.rent=[{key:9,label:'9 月',value:1}];await w.Vue.nextTick();assert.equal(tipFor(r),null,'Changed scope must discard the old tooltip');
 column(r,0).click();await w.Vue.nextTick();d.body.dispatchEvent(new w.Event('pointerdown',{bubbles:true}));await w.Vue.nextTick();assert.equal(tipFor(r),null);
 column(i,0).click();await w.Vue.nextTick();app.unmount();assert.equal(d.querySelector('[role="tooltip"]'),null);assert.deepEqual(errors,[]);
 console.log('PASS: grouped rent/stacked income column hover, moving tooltip, month tap, zero/missing values and room detail, portalling/viewport position, keyboard/Escape, touch retention, scope/resize/outside/unmount cleanup; no RPC or financial changes.');
 }finally{w.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
