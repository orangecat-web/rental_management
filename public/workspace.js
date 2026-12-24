/** One workspace, one data source. No live records or photographs enter localStorage. */
(() => {
  const { createApp, ref, computed, watch, onMounted, onBeforeUnmount, nextTick } = Vue;
  async function start(){if(!await RentalAccess.ready)return;
  const tenantApi = RentalTransport('tenant');
  const app = createApp({
    components: { MonthlyExport: RentalComponents.monthlyExport ? RentalComponents.monthlyExport() : {props:['period','blocked'],template:'<span></span>'}, RepairManager: RentalComponents.repairs ? RentalComponents.repairs() : {template:'<p>修繕元件尚未載入。</p>'}, DepositManager: RentalComponents.deposits ? RentalComponents.deposits() : {template:'<p>押金元件尚未載入，請重新讀取。</p>'}, ExpenseManager: RentalComponents.expenses ? RentalComponents.expenses() : {template:'<p>支出元件尚未載入。</p>'}, TenantEditor: RentalAccess.secureComponent(RentalComponents.tenant()), BillingEditor: RentalAccess.secureComponent(RentalComponents.billing()), RentalReports: RentalComponents.reports() },
    setup() {
      const query = new URLSearchParams(location.search);
      // Share room cards and modal layout across roles; RentalPublic/access/transport still enforce readonly.
      const readonlyMode=false,readonlyTab=ref('data');
      const warmIcons=new Set(['bed','building','calendar','home','clipboard','flag','person','search','tag','bolt','plus','refresh','chevron','info']);function pageIcon(name){return theme.value==='warm'&&!propertyOpen.value&&['overview','rooms'].includes(page.value)&&warmIcons.has(name)?'warm-ab-icons.svg#'+name:'ui-icons.svg#'+name;}
      function warmPiePath(start,end){const point=t=>[120+119*Math.sin(t*2*Math.PI),120-119*Math.cos(t*2*Math.PI)],a=point(start),b=point(end);return 'M120 120 L'+a.join(' ')+' A119 119 0 '+(end-start>.5?1:0)+' 1 '+b.join(' ')+' Z';}
      function selectReadonlyRoom(room){selectedRoom.value=room;readonlyTab.value='data';}
      const settingsPropertyId=ref(''),settingsRoom=ref('');const settingsSection=ref('property');async function openSettings(section){if(editorBusy.value||propertyBusy.value||roomLoading.value)return;settingsSection.value=section;propertyOpen.value=true;await nextTick();document.querySelector('.property-editor')?.scrollIntoView({block:'start'});}
      const theme=ref('warm');try{if(localStorage.getItem('rental-appearance')==='sage')theme.value='sage';}catch{}
      function setTheme(value){if(!['warm','sage'].includes(value))return;theme.value=value;document.documentElement.dataset.theme=value;try{localStorage.setItem('rental-appearance',value);}catch{}}
      document.documentElement.dataset.theme=theme.value;
      function receiptLabelStyle(verified){const total=receiptSummary.value.total;if(!total)return {};const fraction=receiptSummary.value.verified/total,angle=Math.PI*(verified?fraction:1+fraction);return {left:(50+26*Math.sin(angle))+'%',top:(50-26*Math.cos(angle))+'%'};}
      const billingHeading=ref('每月帳務');const billingStartRoom=ref('');function openRoomAccounts(room){const url=new URL(location.href);if(overviewYear.value&&overviewMonth.value){url.searchParams.set('billingYear',overviewYear.value);url.searchParams.set('billingMonth',overviewMonth.value);history.replaceState(null,'',url.pathname+url.search);}navigate('accounts','','accounts',room||'');}
      const billingStartView=ref('accounts');const reportSection=ref('rent');function openReport(section){reportSection.value=section;navigate('reports');}
      const tenantDialog=ref(null),billingEditor=ref(null),expenseEditor=ref(null);let returnFocus=null;
      async function toggleSettings(){if(propertyBusy.value||roomLoading.value||editorBusy.value)return;propertyOpen.value=!propertyOpen.value;if(propertyOpen.value){await nextTick();document.querySelector('.property-editor')?.scrollIntoView({block:'start',behavior:'instant'});}}
      function closeTenant(){if(editorBusy.value){navigationMessage.value='請先儲存或還原修改，再關閉房客資料。';return;}if(typeof tenantDialog.value?.close==='function')tenantDialog.value.close();else tenantDialog.value?.removeAttribute('open');page.value='rooms';selectedRoom.value='';refreshForDateChange();const url=new URL(location.href);url.searchParams.set('view','rooms');history.replaceState(null,'',url.pathname+url.search);nextTick(()=>returnFocus?.focus());}
      async function openMeters(){billingStartView.value='meters';navigate('accounts','','meters');await nextTick();if(billingEditor.value&&!editorBusy.value)billingEditor.value.changeBillingView('meters');}
      async function openExpense(){navigate('expenses');await nextTick();expenseEditor.value?.queueCreate();}

      window.RentalPropertyContext={id:query.get('property')||'default'};
      const page = ref(query.get('view')==='repairs'?'repairs':query.get('view')==='deposits'?'deposits':query.get('view') === 'expenses'&&(RentalAccess.canWrite||window.RentalDemo||window.RentalPublic) ? 'expenses' : query.get('view') === 'reports' ? 'reports' : query.get('view') === 'accounts' ? 'accounts' : query.get('view') === 'tenants' ? 'tenants' : ['rooms','more'].includes(query.get('view')) ? query.get('view') : 'overview');
      const propertyCompatible=ref(false),propertyReady=ref(false),propertyBusy=ref(false),propertyOpen=ref(false),propertyError=ref(''),properties=ref([]),propertyRevision=ref(0),workspaceName=ref('私人管理工作區'),workspaceDraft=ref(''),newPropertyName=ref(''),newPropertyFolder=ref(''),propertyDelete=ref(null),propertyEpoch=ref(0),activeProperty=ref(window.RentalPropertyContext.id);let newPropertyId='';
      const editingProperty=computed(()=>properties.value.find(p=>p.id===(settingsPropertyId.value||activeProperty.value))||properties.value[0]);
      const roomLoading=ref(false),roomSetup=ref(null),roomStep=ref(0),roomMessage=ref(''),newRoom=ref(''),newRoomType=ref('套房'),roomAction=ref(null);
      const editingRoom=computed(()=>roomSetup.value?.rooms.find(r=>r.room===(settingsRoom.value||roomSetup.value?.rooms[0]?.room)));
      const propertyRpc=(action,...args)=>new Promise((resolve,reject)=>tenantApi.script.run.withSuccessHandler(resolve).withFailureHandler(reject)[action](...args));
      const workspaceLogo=ref(''),logoDraft=ref(''),logoVersion=ref(''),logoReady=ref(false),logoBusy=ref(false),logoReview=ref(false),logoMessage=ref('');
      function acceptLogo(r){if(!r||typeof r.version!=='string'||typeof r.dataUrl!=='string'||! /^(?:[A-Za-z0-9_-]{43})?$/.test(r.version)||(r.dataUrl&&!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(r.dataUrl))||r.dataUrl.length>131094||Boolean(r.version)!==Boolean(r.dataUrl))throw Error('Logo 回應格式不正確');workspaceLogo.value=r.dataUrl;logoVersion.value=r.version;logoReady.value=true;}
      async function loadWorkspaceLogo(){if(logoBusy.value)return;logoBusy.value=true;try{acceptLogo(await propertyRpc('getWorkspaceLogo'));logoReview.value=false;logoMessage.value=logoDraft.value?'已重讀共用 Logo，請核對預覽後再儲存。':'工作區 Logo 已讀取。';}catch{logoReady.value=false;logoMessage.value='Logo 暫時無法讀取；若尚未更新驗收 Apps Script，請先更新後再重新讀取。';}finally{logoBusy.value=false;}}
      async function chooseWorkspaceLogo(event){const file=event.target.files?.[0];event.target.value='';if(!RentalAccess.canWrite||logoBusy.value||!file)return;logoBusy.value=true;let bitmap;
        try{if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)throw Error('請選擇 5 MB 以內的 PNG、JPEG 或 WebP 圖片。');bitmap=await createImageBitmap(file);if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>40000000)throw Error('圖片尺寸過大，請先縮小。');const scale=Math.min(1,640/bitmap.width,240/bitmap.height),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const context=canvas.getContext('2d');if(!context)throw Error('瀏覽器無法處理圖片。');context.drawImage(bitmap,0,0,canvas.width,canvas.height);let encoded=canvas.toDataURL('image/png');for(let attempt=0;encoded.length>131094&&attempt<5;attempt++){const smaller=document.createElement('canvas');smaller.width=Math.max(1,Math.floor(canvas.width*.75));smaller.height=Math.max(1,Math.floor(canvas.height*.75));smaller.getContext('2d').drawImage(canvas,0,0,smaller.width,smaller.height);canvas.width=smaller.width;canvas.height=smaller.height;context.drawImage(smaller,0,0);encoded=canvas.toDataURL('image/png');}if(!/^data:image\/png;base64,/.test(encoded)||encoded.length>131094)throw Error('圖片處理後仍超過 96 KB，請選擇較簡單的 Logo。');logoDraft.value=encoded;logoMessage.value='預覽尚未儲存；上傳後套用至此工作區的所有房產。';}catch(e){logoMessage.value=e.message||'圖片處理失敗，請重新選擇。';}finally{bitmap?.close();logoBusy.value=false;}}
      async function saveWorkspaceLogo(){if(!RentalAccess.canWrite||logoBusy.value||!logoReady.value||!logoDraft.value||logoReview.value)return;logoBusy.value=true;try{acceptLogo(await propertyRpc('saveWorkspaceLogo',logoDraft.value,logoVersion.value));logoDraft.value='';logoMessage.value='Logo 已儲存，工作區所有房產共用。';}catch{logoReview.value=true;logoMessage.value='未能確認儲存結果，請先重新讀取共用 Logo 核對；預覽仍保留，不會自動重試。';}finally{logoBusy.value=false;}}
      function acceptProperties(r){if(!r||!Number.isSafeInteger(r.revision)||!Array.isArray(r.items)||!r.items.every(p=>p&&typeof p.name==='string'&&typeof p.id==='string'))throw Error('房產清單格式不正確。');propertyCompatible.value=true;properties.value=r.items.map(p=>({...p,nextName:p.name,nextFolder:p.folderUrl||''}));propertyRevision.value=r.revision;workspaceName.value=workspaceDraft.value=r.workspaceName;}
      async function loadProperties(){if(propertyBusy.value||editorBusy.value||loading.value)return;const previousId=activeProperty.value;propertyBusy.value=true;propertyError.value='';try{acceptProperties(await propertyRpc('getRentalProperties'));if(!properties.value.some(p=>p.id===activeProperty.value&&!p.archived)){activeProperty.value=properties.value.find(p=>!p.archived)?.id||'default';window.RentalPropertyContext.id=activeProperty.value;}window.RentalPropertyContext.name=properties.value.find(p=>p.id===activeProperty.value)?.name;if(previousId!==activeProperty.value){propertyEpoch.value++;tenants.value=[];currentAccounts.value=[];loaded.value=false;}await loadRoomSetup();propertyReady.value=true;}catch(e){propertyError.value='房產清單讀取失敗：'+(e.message||String(e));if(activeProperty.value==='default'&&!propertyCompatible.value){properties.value=[{id:'default',name:'目前房產（清單暫不可用）',archived:false}];await loadRoomSetup();propertyReady.value=true;}else propertyReady.value=false;}finally{propertyBusy.value=false;}}
      function switchProperty(event){const id=event.target.value;if(editorBusy.value||loading.value||propertyBusy.value||roomLoading.value||propertyOpen.value){event.target.value=activeProperty.value;navigationMessage.value='請先完成儲存或關閉房產設定。';return;}if(!properties.value.some(p=>p.id===id&&!p.archived))return;window.RentalPhotoMemory?.clear();activeProperty.value=id;window.RentalPropertyContext.id=id;window.RentalPropertyContext.name=properties.value.find(p=>p.id===id)?.name;propertyEpoch.value++;tenants.value=[];currentAccounts.value=[];loaded.value=false;selectedRoom.value='';const url=new URL(location.href);url.searchParams.set('property',id);url.searchParams.delete('billingMonth');url.searchParams.delete('billingYear');history.replaceState(null,'',url.pathname+url.search);roomSetup.value=null;loadRoomSetup().then(()=>{if(['overview','rooms','tenants'].includes(page.value)&&roomSetup.value?.confirmed)loadOverview();});}
      async function saveProperty(mode,p){if(!RentalAccess.canWrite||propertyBusy.value||editorBusy.value)return;propertyBusy.value=true;propertyError.value='';try{if(mode==='create'&&!newPropertyId)newPropertyId='p-'+crypto.randomUUID();const id=mode==='create'?newPropertyId:p?.id||activeProperty.value;const r=await propertyRpc('saveRentalProperty',mode,id,mode==='create'?newPropertyName.value:p?.nextName||'',workspaceDraft.value,mode==='create'?newPropertyFolder.value:p?.nextFolder||'',propertyRevision.value);acceptProperties(r);if(mode==='update'){window.RentalPropertyContext.name=properties.value.find(p=>p.id===activeProperty.value)?.name;propertyEpoch.value++;}if(mode==='create'){newPropertyName.value='';newPropertyFolder.value='';newPropertyId='';}propertyDelete.value=null;propertyError.value='房產設定已儲存。';if(!r.items.some(p=>p.id===activeProperty.value&&!p.archived)){activeProperty.value=r.items.find(p=>!p.archived).id;window.RentalPropertyContext.id=activeProperty.value;window.RentalPropertyContext.name=r.items.find(p=>p.id===activeProperty.value)?.name;const url=new URL(location.href);url.searchParams.set('property',activeProperty.value);history.replaceState(null,'',url.pathname+url.search);propertyEpoch.value++;tenants.value=[];currentAccounts.value=[];loaded.value=false;await loadRoomSetup();if(['overview','rooms','tenants'].includes(page.value))await loadOverview();}}catch(e){propertyError.value='設定結果待核對：'+e.message+'。請重新讀取清單確認，勿重複新增。';}finally{propertyBusy.value=false;}}

      async function loadRoomSetup(){if(roomLoading.value)return;roomLoading.value=true;roomSetup.value=null;roomStep.value=0;roomMessage.value='';try{const r=await propertyRpc('getRoomSetupState');if(!Array.isArray(r?.rooms)||typeof r.confirmed!=='boolean')throw Error('房間設定格式不正確');roomSetup.value={...r,rooms:r.rooms.map(x=>({...x,nextRoom:x.room,nextType:x.roomType||'套房'}))};if(!r.confirmed)propertyOpen.value=true;}catch(e){roomMessage.value='房間設定讀取失敗：'+e.message;}finally{roomLoading.value=false;}}
      async function retryWorkspaceRead(){if(propertyBusy.value||roomLoading.value||editorBusy.value||loading.value)return;await loadProperties();if(propertyReady.value&&roomSetup.value?.confirmed&&['overview','rooms','tenants'].includes(page.value))await loadOverview();}
      async function manageProperty(id){if(editorBusy.value||propertyBusy.value||roomLoading.value)return;window.RentalPhotoMemory?.clear();selectedRoom.value='';const url=new URL(location.href);url.searchParams.set('property',id);url.searchParams.delete('billingMonth');url.searchParams.delete('billingYear');history.replaceState(null,'',url.pathname+url.search);activeProperty.value=id;window.RentalPropertyContext.id=id;window.RentalPropertyContext.name=properties.value.find(p=>p.id===id)?.name;propertyEpoch.value++;tenants.value=[];currentAccounts.value=[];loaded.value=false;await loadRoomSetup();}
      async function saveRoom(mode,r){if(!RentalAccess.canWrite||propertyBusy.value)return;propertyBusy.value=true;roomMessage.value='';try{if(mode==='add'&&!/^\d{3,8}$/.test(newRoom.value))throw Error('請輸入 3～8 位數字房號');await propertyRpc('saveRoomSetting',mode,mode==='add'?newRoom.value:r.room,mode==='rename'?r.nextRoom:'',mode==='add'?newRoomType.value:r.nextType,r?.version||'');newRoom.value='';roomAction.value=null;await loadRoomSetup();propertyEpoch.value++;loaded.value=false;roomMessage.value='房間設定已更新。';}catch(e){roomMessage.value='結果待核對：'+e.message+'。請重新讀取確認，勿重複新增。';}finally{propertyBusy.value=false;}}
      async function reviewRooms(){if(!RentalAccess.canWrite||propertyBusy.value)return;propertyBusy.value=true;try{const r=await propertyRpc('confirmRoomSetup',1,roomSetup.value.version);if(r.step!==2)throw Error('確認回應不正確');roomStep.value=2;}catch(e){roomMessage.value='確認失敗：'+e.message;}finally{propertyBusy.value=false;}}
      async function confirmRooms(){if(!RentalAccess.canWrite||propertyBusy.value||roomStep.value!==2)return;propertyBusy.value=true;try{const r=await propertyRpc('confirmRoomSetup',2,roomSetup.value.version);if(!r.confirmed)throw Error('確認結果不符');await loadRoomSetup();propertyEpoch.value++;roomMessage.value='房間已全部建齊，已啟用後續功能。';}catch(e){roomMessage.value='結果待核對：'+e.message;}finally{propertyBusy.value=false;}}
      function leaseReminder(room){return window.RentalLeaseReminder(room);}
      const lastTenantDay=ref('');
      const tenants = ref([]), loading = ref(false), loaded = ref(false), status = ref('正在讀取房間資料……');
      const overviewYears=ref([]),overviewMonths=ref([]),overviewYear=ref(0),overviewMonth=ref(0),periodLoading=ref(false);
      const billingRpc=(action,...args)=>new Promise((resolve,reject)=>RentalTransport('billing').script.run.withSuccessHandler(resolve).withFailureHandler(reject)[action](...args));
      const currentAccounts=ref([]),paymentPeriod=ref(''),accountsReady=ref(false);
      const applicableAccounts=computed(()=>currentAccounts.value.filter(a=>a.historySettlement!=='not_applicable'));
      const applicableCount=computed(()=>applicableAccounts.value.length),verifiedCount=computed(()=>applicableAccounts.value.filter(a=>a.isReceived&&typeof a.receiptTotal==='number').length),pendingAccounts=computed(()=>applicableCount.value-verifiedCount.value);
      const expiringRooms=computed(()=>tenants.value.filter(t=>!!leaseReminder(t)).length);
      const receiptSummary=computed(()=>{const out={verified:0,pending:0,total:0,unknown:0};const seen=new Set();for(const a of applicableAccounts.value){const key=a.receiptId||a.billingGroup||a.room;if(seen.has(key))continue;seen.add(key);if(a.isReceived&&typeof a.receiptTotal==='number'&&Number.isFinite(a.receiptTotal)&&a.receiptTotal>=0)out.verified+=a.receiptTotal;else{const due=a.receiptSuggestedAmount??(typeof a.netDue==='number'?a.netDue+(a.receiptDeposit||0):null);if(typeof due==='number'&&Number.isFinite(due)&&due>=0)out.pending+=due;else out.unknown++;}}out.total=out.verified+out.pending;return out;});
      const meterProgress=computed(()=>{const rows=currentAccounts.value.filter(a=>a.meter&&a.meter.billingApplicable!==false&&!a.vacant);const done=rows.filter(a=>typeof a.meter.currentReading==='number').length;return{done,total:rows.length,label:!accountsReady.value?'尚未讀取':rows.length?done+'／'+rows.length:'本月不需抄表'};});

      const roomPayment=room=>currentAccounts.value.find(a=>a.room===room);
      const roomFilter=ref('all'),leaseFilter=ref('all');const search = ref(''), selectedRoom = ref(''), editorBusy = ref(false), navigationMessage = ref('');
      const nav = [{id:'overview',label:'今天',icon:'M5 4h14v17H5z M8 2v5 M16 2v5 M5 10h14'},{id:'rooms',label:'房間',icon:'M3 20V8 M3 15h18v5 M3 11h18v4 M7 8h4v3'},{id:'accounts',label:'帳務',icon:'M3 6c0-3 7-3 7 0s-7 3-7 0 M3 6v12c0 3 7 3 7 0V6 M14 10c0-3 7-3 7 0s-7 3-7 0 M14 10v8c0 3 7 3 7 0v-8'},{id:'expenses',label:'支出',icon:'M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h6'},{id:'more',label:'更多',icon:'M5 12h.01 M12 12h.01 M19 12h.01'}];
      const title = computed(() => propertyOpen.value?({property:'房產與工作區',rooms:'房間設定',branding:'名稱與 Logo'})[settingsSection.value]:({overview:'今天・本月概況',rooms:readonlyMode?'公開租屋資訊':'房間列表',tenants:'房間列表',accounts:billingHeading.value,repairs:'修繕紀錄',expenses:'每月支出',deposits:'押金與退租結算',more:'更多',reports:({rent:'租金與實收',signing:'簽約款與歷史核對',electricity:'用電統計'})[reportSection.value]})[page.value]||nav.find(item => item.id === (page.value==='tenants'?'rooms':page.value))?.label || (page.value==='reports'?'統計與報表':'租務管理'));
      watch(title, value => { document.title = '租屋管理 | ' + value; }, {immediate:true});
      watch([page,propertyOpen],([value,settings])=>{document.getElementById('app').dataset.page=settings?'settings':value;},{immediate:true});
      const subtitles = { rooms:'查看房間、房客與租約，點選房間開啟詳細資料。', more:'外觀、統計與工作區設定。', expenses:'獨立記錄日常現金支出，不併入租金、電費或收租統計。', reports: '租金收繳、全部用電與單房趨勢，在這裡一起掌握。', overview: '從房間開始，整理房客、租約與每月帳務。', tenants: '基本資料、聯絡方式與合約，在同一處查看與修改。', accounts: '收款、抄表、照片與電費通知，都從這裡處理。' };
      const money = value => value === null || value === undefined || value === '' ? '未填寫' : new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 }).format(value);
      const totalRent = computed(() => tenants.value.reduce((sum, t) => sum + (typeof t.rent === 'number' ? t.rent : 0), 0));
      const missingRent = computed(() => tenants.value.filter(t => t.rent === null || t.rent === undefined).length);
      const vacantRooms=computed(()=>tenants.value.filter(t=>t.vacant===true));
      const withContract = computed(() => tenants.value.filter(t => t.contractLinks?.length).length);
      const withName = computed(() => tenants.value.filter(t => t.name?.trim()).length);
      const filteredRooms = computed(() => {
        const needle = search.value.trim().toLocaleLowerCase();
        return tenants.value.filter(t=>(roomFilter.value==='all'||(roomFilter.value==='reserved'?!!t.upcomingLease:roomFilter.value==='vacant'?t.vacant===true:t.vacant!==true))&&(leaseFilter.value==='all'||!!leaseReminder(t))&&(!needle||[t.room,t.name,t.upcomingLease?.name].some(v=>String(v||'').toLocaleLowerCase().includes(needle))));
      });
      const readonlyTenant=computed(()=>filteredRooms.value.find(t=>t.room===selectedRoom.value)||filteredRooms.value[0]||null);
      const readonlyAccount=computed(()=>currentAccounts.value.find(a=>a.room===readonlyTenant.value?.room)||null);
      function acceptTenants(records) {
        if (!Array.isArray(records)) throw Error('房客資料格式不正確。');
        const rooms = new Set();
        for (const t of records) {
          if (!t || !/^\d{3,8}$/.test(String(t.room)) || rooms.has(String(t.room)) ||
              (t.rent !== null && t.rent !== undefined && (typeof t.rent !== 'number' || !Number.isFinite(t.rent) || t.rent < 0))) throw Error('房號或租金格式不正確。');
          rooms.add(String(t.room));
        }
        const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
        const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
        tenants.value = records.map(t => {
          const occupancy=t.occupancy,card={...t,...(occupancy||{}),room:String(t.room),upcomingLease:window.RentalUpcomingLease?.(t,today)||null};
          // The saved effective lease dates are current; occupancy snapshots may predate a renewal.
          // Keep current occupant/rent and future leases separate; never rewrite billing snapshots.
          if(occupancy&&!t.vacant&&!occupancy.vacant&&typeof t.name==='string'&&t.name.trim()&&t.name===occupancy.name&&
              validDate(t.startDate)&&validDate(t.endDate)&&t.startDate<=today&&t.endDate>=t.startDate){
            card.startDate=t.startDate;card.endDate=t.endDate;
          }
          return card;
        });
        lastTenantDay.value=today;loaded.value = true;
      }
      function refreshForDateChange(){
        const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
        if(!lastTenantDay.value||lastTenantDay.value===today||document.hidden||editorBusy.value||loading.value||propertyBusy.value||propertyOpen.value||!propertyReady.value||!['rooms','overview'].includes(page.value))return;
        loadOverview(); // Read current server occupancy; never create or update a bill.
      }
      let dayRefreshTimer;
      onBeforeUnmount(()=>{window.clearInterval(dayRefreshTimer);window.removeEventListener('focus',refreshForDateChange);document.removeEventListener('visibilitychange',refreshForDateChange);});
      async function loadOverview() {
        if (!roomSetup.value?.confirmed || loading.value || editorBusy.value) return;
        accountsReady.value=false;loading.value = true; status.value = '正在讀取房間資料……';
        try {
          const result = await new Promise((resolve, reject) => tenantApi.script.run.withSuccessHandler(resolve).withFailureHandler(reject).getTenantData());
          acceptTenants(result); status.value = '已讀取 ' + result.length + ' 間房間的資料';
          await loadOverviewAccounts(true);
        } catch (error) { status.value = '讀取失敗：' + (error.message || String(error)); }
        finally { loading.value = false; }
      }
      async function changeOverviewYear(){overviewMonth.value=0;await loadOverviewAccounts(true);}
      async function loadOverviewAccounts(refresh=false){
        if(periodLoading.value)return;periodLoading.value=true;accountsReady.value=false;currentAccounts.value=[];const epoch=propertyEpoch.value;
        try{
          const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'numeric'}).formatToParts(new Date()),nowY=Number(parts.find(p=>p.type==='year').value),nowM=Number(parts.find(p=>p.type==='month').value);
          if(refresh===true||!overviewYears.value.length){const ys=await billingRpc('getAvailableBillingYears');if(!Array.isArray(ys)||!ys.every(y=>Number.isInteger(y)&&y>=1900&&y<=9999))throw Error('年份格式不正確');if(epoch!==propertyEpoch.value)return;overviewYears.value=[...new Set(ys)].sort((a,b)=>b-a);if(!ys.includes(overviewYear.value))overviewYear.value=ys.includes(nowY)?nowY:overviewYears.value[0]||0;}
          if(!overviewYear.value)throw Error('尚無帳務年份');
          const ms=await billingRpc('getAvailableBillingMonths',overviewYear.value);if(!Array.isArray(ms)||!ms.every(m=>Number.isInteger(m)&&m>=1&&m<=12))throw Error('月份格式不正確');if(epoch!==propertyEpoch.value)return;overviewMonths.value=[...new Set(ms)].sort((a,b)=>a-b);if(!ms.includes(overviewMonth.value))overviewMonth.value=overviewYear.value===nowY&&ms.includes(nowM)?nowM:overviewMonths.value.at(-1)||0;if(!overviewMonth.value)throw Error('本年尚無帳務月份');
          const y=overviewYear.value,m=overviewMonth.value;paymentPeriod.value=y+'-'+String(m).padStart(2,'0');const records=await billingRpc('getMonthlyAccounts',y,m);if(!Array.isArray(records)||!records.every(a=>a.year===y&&a.month===m))throw Error('月份回應不符');if(epoch!==propertyEpoch.value)return;currentAccounts.value=records;accountsReady.value=true;
        }catch(e){if(epoch===propertyEpoch.value){paymentPeriod.value='';status.value+='｜收款資料未讀取：'+e.message;}}finally{periodLoading.value=false;}
      }
      function navigate(next, room = '', billingView = 'accounts',billingRoom = '') {
        if(!roomSetup.value){navigationMessage.value='房間設定尚未讀取成功，請重新讀取連線資料；目前無法確認設定狀態。';return;}
        if(!roomSetup.value.confirmed){propertyOpen.value=true;navigationMessage.value='請先完成房間建齊的兩次確認。';return;}
        if (editorBusy.value) { navigationMessage.value = '有未儲存的修改或資料處理中，請先儲存、還原或等待完成。'; return; }
        if(next==='accounts'){billingStartView.value=billingView;billingStartRoom.value=billingRoom;}navigationMessage.value = ''; selectedRoom.value = room; page.value = next;if(next==='overview'||['rooms','tenants'].includes(next)&&!loaded.value)loadOverview();if(next==='tenants'){returnFocus=document.activeElement;nextTick(()=>{if(tenantDialog.value&&!tenantDialog.value.open)typeof tenantDialog.value.showModal==='function'?tenantDialog.value.showModal():tenantDialog.value.setAttribute('open','');});}
        const url = new URL(location.href); url.searchParams.delete('page');
        if (next === 'overview') url.searchParams.delete('view'); else url.searchParams.set('view', next);
        history.replaceState(null, '', url.pathname + url.search);
      }
      watch(page,async value=>{await nextTick();if(value!=='tenants'&&tenantDialog.value?.open){if(typeof tenantDialog.value.close==='function')tenantDialog.value.close();else tenantDialog.value.removeAttribute('open');}if(value==='tenants'&&tenantDialog.value&&!tenantDialog.value.open)typeof tenantDialog.value.showModal==='function'?tenantDialog.value.showModal():tenantDialog.value.setAttribute('open','');});
      onMounted(() => {dayRefreshTimer=window.setInterval(refreshForDateChange,60000);window.addEventListener('focus',refreshForDateChange);document.addEventListener('visibilitychange',refreshForDateChange);window.addEventListener('rental-open-deposits',event=>{navigate('deposits',event.detail?.room||'');});if(page.value==='tenants')nextTick(()=>{if(tenantDialog.value&&!tenantDialog.value.open){if(typeof tenantDialog.value.showModal==='function')tenantDialog.value.showModal();else tenantDialog.value.setAttribute('open','');}});
        loadWorkspaceLogo();
        loadProperties().then(()=>{if(propertyReady.value&&['overview','rooms','tenants'].includes(page.value))loadOverview();});
        window.addEventListener('beforeunload', event => { if (editorBusy.value) { event.preventDefault(); event.returnValue = ''; } });
      });
      return {pageIcon,warmPiePath,receiptLabelStyle,billingHeading,readonlyMode,readonlyTab,selectReadonlyRoom,readonlyTenant,readonlyAccount,billingStartRoom,openRoomAccounts,settingsPropertyId,settingsRoom,editingProperty,editingRoom, settingsSection,openSettings,toggleSettings,billingStartView,reportSection,openReport,overviewYears,overviewMonths,overviewYear,overviewMonth,periodLoading,changeOverviewYear,loadOverviewAccounts,roomFilter,leaseFilter,theme,setTheme,tenantDialog,billingEditor,expenseEditor,closeTenant,openMeters,openExpense,accountsReady,pendingAccounts,expiringRooms,receiptSummary,verifiedCount,applicableCount,meterProgress,workspaceLogo,logoDraft,logoReady,logoBusy,logoReview,logoMessage,loadWorkspaceLogo,chooseWorkspaceLogo,saveWorkspaceLogo,roomLoading,roomSetup,roomStep,roomMessage,newRoom,newRoomType,roomAction,loadRoomSetup,manageProperty,saveRoom,reviewRooms,confirmRooms,retryWorkspaceRead,leaseReminder,propertyCompatible,propertyReady,propertyBusy,propertyOpen,propertyError,properties,propertyRevision,workspaceName,workspaceDraft,newPropertyName,newPropertyFolder,propertyDelete,propertyEpoch,activeProperty,loadProperties,switchProperty,saveProperty,access:RentalAccess.state, currentAccounts,roomPayment, paymentPeriod, page, nav, title, subtitles, tenants, search, selectedRoom, editorBusy, navigationMessage, loading, loaded, status,
        refreshForDateChange,money, vacantRooms, totalRent, missingRent, withContract, withName, filteredRooms, acceptTenants, loadOverview, navigate };
    }
  });
  app.config.errorHandler = () => { document.getElementById('workspace-error').hidden = false; };
  RentalAccess.install(app);
  app.mount('#app');
  }
  start();
})();
