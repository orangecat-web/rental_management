/** One worksheet for all rooms. Reuses the signed APIs and optimistic field checks. */
window.RentalComponents ||= {};
window.RentalComponents.meterWorksheet = function (api) {
  const { ref, computed, watch, nextTick, onBeforeUnmount } = Vue;
  return {
    components:{MeterPhotoUpload:RentalComponents.paymentPhotoUpload?.(api,{kind:'meter'})||{template:'<span></span>'}},
    props: { accounts: Array, year: Number, month: Number, blocked: Boolean, noticeUrl: Function },
    emits: ['dirty-change','busy-change','field-saved','reconciled','refresh-request'],
    template: `
<section class="meter-sheet" aria-label="整月電表抄錄表">
  <div class="meter-sheet-toolbar"><div class="meter-mode" role="group" aria-label="抄表模式"><button @click="meterMode='single'" :aria-pressed="meterMode==='single'">逐房</button><button @click="meterMode='batch'" :aria-pressed="meterMode==='batch'">整批</button></div><label v-write class="meter-common-date">本期抄表日：<input type="date" v-model="commonDate" :disabled="locked||historical" @input="acknowledgeDate" aria-label="本期共同抄表日"></label><label v-if="meterMode==='single'">房間<select v-model="selectedMeterRoom" aria-label="逐房抄表房間"><option v-for="entry in entries" :value="entry.room">{{entry.room}} 房</option></select></label><slot name="notices"></slot></div>
  <p class="meter-batch-status" role="status" aria-live="polite">{{status}}</p><p v-if="!validDate" class="meter-sheet-hint">請選擇有效的共同抄表日期；可以與帳務月份不同。</p>
  <div class="meter-sheet-rows" role="table" aria-label="各房電表度數"><div class="meter-column-head" role="row"><span>房間</span><span>前期電表與日期</span><span>本期電表</span><span>本期用電與電費</span><span>照片與通知</span></div>
    <article v-for="entry in visibleEntries" :key="entry.room" class="meter-sheet-row" role="row" :aria-label="entry.room+' 房電表'">
      <div class="meter-room-title"><h2>{{entry.room}}</h2><span>{{entry.name||'未填居住者'}}</span></div>
      <div class="meter-previous"><strong>{{format(entry.previousReading)}} 度</strong><span>{{entry.previousDate||'前期日期待補'}}</span></div>
      <label class="meter-current"><span>本期電表</span><input type="number" step="any" :min="entry.previousReading??0" v-model="entry.draft" :disabled="historical||locked||entry.previousReading===null||entry.billingApplicable===false" @input="entry.conflict=false;entry.message=''" :aria-label="entry.room+' 房本期電表'" :placeholder="entry.billingApplicable===false?'不需填寫':'待抄表'"><span>原紀錄：{{format(entry.savedReading)}} 度</span><span v-if="commonDate!==entry.savedDate">已儲存抄表日：{{entry.savedDate||'未填寫'}}</span></label>
      <div class="meter-amount"><strong>{{entry.billingApplicable===false?'本期不計用電':usage(entry)===null?'本期用電：待計算':format(usage(entry))+' 度'}}</strong><span>電費 NT$ {{entry.billingApplicable===false?'0':usage(entry)===null?'—':format(usage(entry)*5)}}</span></div>
      <div class="meter-row-photo"><meter-photo-upload :year="year" :month="month" :room="entry.room" :reading-date="entry.savedDate" :blocked="locked||dirty||reviewRequired||!entry.savedDate||!!(commonDate&&commonDate!==entry.savedDate)" @busy-change="uploadBusy=$event" @dirty-change="uploadDraft=$event" @uploaded="meterUploaded(entry,$event)"></meter-photo-upload><div class="meter-photo-actions"><a v-if="entry.savedDate&&(!commonDate||commonDate===entry.savedDate)" :href="entry.driveLink||'#'" @click.prevent="openPhoto(entry)" :aria-label="entry.room+' 房開啟本期電表照片'">本期電表照片</a><p v-else>請先儲存抄表日期</p><div v-if="noticeUrl" class="meter-notice"><a v-if="entry.billingApplicable!==false&&!dirty&&!reviewRequired&&!locked" class="notice-link" :href="noticeUrl({room:entry.room,year,month})" target="_blank" rel="noopener noreferrer" :aria-label="month+' 月 '+entry.room+' 房電費通知預覽'">預覽電費通知</a><p v-else-if="entry.billingApplicable!==false">儲存核對後可預覽通知</p></div></div></div>
      <div v-if="entry.conflict||entry.billingApplicable===false||readingError(entry)||entry.message||entry.photoMessage" class="meter-row-alerts"><p v-if="entry.conflict" class="meter-field-error">試算表已有其他修改，請還原此房或重新核對。</p><p v-if="entry.billingApplicable===false" class="meter-sheet-hint">{{entry.billingMessage}}</p><p v-if="readingError(entry)" class="meter-field-error">{{readingError(entry)}}</p><p v-if="entry.message" class="meter-row-message" role="status">{{entry.message}}</p><span v-if="entry.photoMessage" class="meter-photo-message">{{entry.photoMessage}}</span><button v-if="entry.conflict" @click="restoreEntry(entry)" :disabled="locked">還原此房</button></div>
    </article>
  </div>
  <div class="meter-sheet-actions"><button @click="loadPhotos" :disabled="locked">更新照片連結</button><button v-write @click="applyDateAndPhotos" :disabled="historical||locked||reviewRequired||!validDate">套用抄表日期並更新連結</button><button v-write @click="restore" :disabled="locked||!dirty">還原全部未儲存輸入</button><button v-write class="primary" @click="saveAll" :disabled="historical||locked||reviewRequired||!dirty||!validDate">儲存全部抄表</button><button v-if="reviewRequired" @click="reconcile" :disabled="locked">重新讀取核對，保留未完成輸入</button></div>
  <p class="meter-sheet-hint">單月既有住戶計費；雙月、新入住當月及空房免電費。缺值不當 0。照片點擊才載入。</p>
</section>`,
    setup(props, { emit }) {
      const uploadBusy=ref(false),uploadDraft=ref(false);
      const meterMode=ref('batch'),selectedMeterRoom=ref('');
      const preview=window.RentalPhotoPreview.create();
      onBeforeUnmount(()=>preview.close());
      const historical=computed(()=>props.accounts.some(a=>a.financialLocked&&!a.meterEditable));
      const entries = ref([]), commonDate = ref(''), status = ref(''), working = ref(false), photoBusy = ref(false), reviewRequired = ref(false);
      let currentPeriod = '', initialDate = '';
      const format = v => v === null || v === undefined || v === '' ? '—' : new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2}).format(v);
      const minDate = computed(()=>props.year+'-'+String(props.month).padStart(2,'0')+'-01');
      const maxDate = computed(()=>props.year+'-'+String(props.month).padStart(2,'0')+'-'+new Date(props.year,props.month,0).getDate());
      const validDate = computed(()=>/^\d{4}-\d{2}-\d{2}$/.test(commonDate.value) && Number.isFinite(Date.parse(commonDate.value+'T00:00:00Z')) && new Date(commonDate.value+'T00:00:00Z').toISOString().slice(0,10)===commonDate.value);
      const locked = computed(()=>props.blocked || working.value || photoBusy.value || uploadBusy.value);
      const rawDraft = entry => entry.draft === '' ? null : Number(entry.draft);
      const readingDirty = entry => String(entry.draft ?? '') !== String(entry.savedReading ?? '');
      const dateDirty = entry => entry.billingApplicable!==false && commonDate.value !== initialDate && commonDate.value !== entry.savedDate;
      const dirty = computed(()=>entries.value.some(e=>readingDirty(e)||dateDirty(e)));
      watch([dirty,uploadDraft],()=>emit('dirty-change',dirty.value||uploadDraft.value),{immediate:true});
      watch(()=>working.value||photoBusy.value||uploadBusy.value,value=>emit('busy-change',value),{immediate:true});
      function sync(records) {
        const period=props.year+'-'+props.month, fresh=period!==currentPeriod;
        const old=new Map(fresh?[]:entries.value.map(e=>[e.room,e]));
        entries.value=records.filter(a=>a.meter).map(a=>{
          const e=old.get(a.room), m=a.meter, hadDraft=e&&readingDirty(e);
          const changed=e&&m.currentReading!==e.savedReading&&String(m.currentReading??'')!==String(e.draft??'');
          return {room:a.room,name:a.name,billingApplicable:m.billingApplicable,billingMessage:m.billingMessage||'',previousReading:typeof m.previousReading==='number'?m.previousReading:null,
            previousDate:m.previousReadingDate||'',savedDate:m.currentReadingDate||'',savedReading:m.currentReading??null,
            draft:hadDraft?e.draft:String(m.currentReading??''),conflict:!!(hadDraft&&(changed||e?.conflict)),message:e?.message||'',
            driveLink:e?.photoDate===(m.currentReadingDate||'')?e.driveLink||'':'',photoDate:e?.photoDate===(m.currentReadingDate||'')?e.photoDate:'',photoMessage:e?.photoDate===(m.currentReadingDate||'')?e.photoMessage||'':''};
        });
        const dates=[...new Set(entries.value.map(e=>e.savedDate))], uniform=dates.length===1?dates[0]:'';
        if(fresh || commonDate.value===initialDate) commonDate.value=uniform;
        initialDate=uniform;currentPeriod=period;
      }
      watch(()=>props.accounts,sync,{immediate:true});
      function acknowledgeDate(){status.value=''}
      function readingError(e){
        if(e.billingApplicable===false)return '';
        if(e.previousReading===null)return '前期度數尚未帶入，請先初始化本月或補齊前期紀錄。';
        if(e.draft==='')return '';
        const n=rawDraft(e);
        if(!Number.isFinite(n)||n<0)return '請輸入有效的電表度數。';
        if(n<e.previousReading)return '本期電表不能小於前期電表。';
        return '';
      }
      const usage=e=>e.billingApplicable===false||e.draft===''||readingError(e)?null:rawDraft(e)-e.previousReading;
      function restoreEntry(e){e.draft=String(e.savedReading??'');e.conflict=false;e.message='已還原此房度數。'}
      function restore(){entries.value.forEach(restoreEntry);commonDate.value=initialDate;status.value='已還原尚未儲存的輸入。已寫入試算表的資料仍保留。'}
      function validateRecords(records){
        if(!Array.isArray(records)||!records.every(a=>a&&a.year===props.year&&a.month===props.month&&/^\d+$/.test(String(a.room))&&a.meter&&typeof a.meter==='object')||new Set(records.map(a=>a.room)).size!==records.length)throw Error('帳務回應格式不正確，請稍後重新讀取。');
        return records;
      }
      async function reconcile(){
        if(locked.value)return;working.value=true;status.value='正在核對試算表，保留未完成的度數輸入……';
        try{const records=validateRecords(await api.accounts(props.year,props.month));sync(records);emit('reconciled',records);reviewRequired.value=false;
          status.value='已重新讀取。請核對各房「試算表目前」度數；有衝突的房間請還原或重新輸入。';}
        catch(error){status.value='核對失敗：'+error.message}finally{working.value=false}
      }
      async function persist(mode){if(historical.value)return false;
        if(locked.value||reviewRequired.value||!validDate.value)return false;
        const targets=entries.value.filter(e=>e.billingApplicable!==false&&(mode==='date'?commonDate.value!==e.savedDate:readingDirty(e)||commonDate.value!==e.savedDate));
        if(targets.some(e=>e.conflict)){status.value='有其他修改尚未核對，請先處理標示的房間。';return false}
        if(mode!=='date'&&targets.some(e=>readingDirty(e)&&readingError(e))){status.value='請先修正各房標示的電表度數。';return false}
        working.value=true;const year=props.year,month=props.month,date=commonDate.value;let completed=0;
        try{
          for(const e of targets){
            status.value='儲存中：'+completed+' / '+targets.length+' 間（'+e.room+' 房）';
            if(mode!=='date'&&readingDirty(e)){
              const expected=e.savedReading, value=String(e.draft??'');
              const result=await api.saveField(year,month,e.room,'currentReading',value,expected);
              if(result?.value!==null&&(typeof result?.value!=='number'||!Number.isFinite(result.value)||result.value<0))throw Error('度數儲存回應不正確。');
              e.savedReading=result.value;e.draft=String(result.value??'');emit('field-saved',{room:e.room,field:'currentReading',value:result.value});
            }
            if(date!==e.savedDate){
              const result=await api.saveField(year,month,e.room,'currentReadingDate',date,e.savedDate);
              if(result?.value!==date)throw Error('日期儲存回應不正確。');
              e.savedDate=result.value;emit('field-saved',{room:e.room,field:'currentReadingDate',value:result.value});
            }
            e.message=mode==='date'?'共同抄表日已儲存。':'本期抄表已儲存。';completed++;
          }
          initialDate=date;status.value=targets.length?'已儲存 '+completed+' 間'+(mode==='date'?'共同抄表日。':'本期抄表資料。'):'沒有需要寫入的變更。';
          return true;
        }catch(error){reviewRequired.value=true;status.value='已完成 '+completed+' / '+targets.length+' 間；其餘尚未確認：'+error.message+'。請重新讀取核對，系統不會自動重送。';return false}
        finally{working.value=false}
      }
      async function saveAll(){if(await persist('all')){await nextTick();emit('refresh-request')}}
      const driveUrl=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(id)?'https://drive.google.com/file/d/'+id+'/view':'';
      async function reference(entry){
        if(!entry.savedDate)throw Error('請先儲存本期抄表日期。');
        const date=entry.savedDate,result=await api.meterPhotoReference(props.year,props.month,entry.room);
        if(entry.savedDate!==date)throw Error('抄表日期已變更，請重新開啟連結。');
        if(!result||typeof result.found!=='boolean')throw Error('照片連結回應格式不正確。');
        if(!result.found)throw Error(result.message||'尚未找到本期電表照片。');
        if(result.readingDate!==date||!driveUrl(result.id))throw Error('照片日期或連結不符。');
        entry.driveLink=driveUrl(result.id);entry.photoDate=date;entry.photoMessage='抄表日：'+date+'；點擊連結開啟原圖。';return entry.driveLink;
      }
      async function loadPhotos(){
        if(locked.value||reviewRequired.value)return;
        photoBusy.value=true;let completed=0,found=0,failed=0,index=0;
        const queue=[...entries.value];
        async function worker(){while(index<queue.length){const e=queue[index++];e.driveLink='';try{await reference(e);found++;}catch(error){e.photoMessage='連結讀取失敗：'+error.message;failed++;}finally{completed++;status.value='連結讀取中：'+completed+' / '+queue.length+' 間';}}}
        try{await Promise.all([worker(),worker()]);status.value='照片連結處理完成：'+queue.length+' 間，取得 '+found+' 個連結'+(failed?'，'+failed+' 間尚無有效連結':'')+'；未下載圖片內容。';}finally{photoBusy.value=false;}
      }
      async function meterUploaded(entry,result){entry.driveLink='';entry.photoDate='';await loadPhotos();status.value=entry.room+' 房電表照片已上傳並配對；日期、度數與電費保持原值。';}
      function openPhoto(entry){
        if(locked.value)return;
        const date=entry.savedDate,year=props.year,month=props.month;
        preview.open(entry.room+' 房／本期電表照片',async()=>{
          const result=await api.meterPhoto(year,month,entry.room);
          if(!result?.found)throw Error(result?.message||'尚未找到本期電表照片。');
          if(entry.savedDate!==date||result.readingDate!==date)throw Error('照片日期與本期抄表日不一致，請重新核對。');
          return result.dataUrl;
        });
      }
      async function applyDateAndPhotos(){if(await persist('date')){await nextTick();await loadPhotos()}}
      const visibleEntries=computed(()=>meterMode.value==='batch'?entries.value:entries.value.filter(e=>e.room===(selectedMeterRoom.value||entries.value[0]?.room)));
      return {uploadBusy,uploadDraft,meterUploaded,meterMode,selectedMeterRoom,visibleEntries,openPhoto,historical,entries,commonDate,status,working,photoBusy,reviewRequired,minDate,maxDate,validDate,locked,dirty,format,usage,readingError,acknowledgeDate,restoreEntry,restore,reconcile,saveAll,applyDateAndPhotos,loadPhotos};
    }
  };
};
