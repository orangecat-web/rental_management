/** New evidence uploads. Only component memory holds drafts; no OCR or cash inference. */
window.RentalComponents ||= {};
window.RentalComponents.paymentPhotoUpload=function(api,options={}){
 const meter=options.kind==='meter',label=meter?'電表照片':'匯款證明',folderLabel=meter?'02.電錶截圖':'01.租金匯款截圖',maxImages=meter?1:3;
 const stateMethod=meter?'meterUploadState':'uploadState',uploadMethod=meter?'uploadMeterPhoto':'uploadPhotos';
 const {ref,computed,watch,nextTick,onBeforeUnmount}=Vue;
 return {props:{year:Number,month:Number,room:String,readingDate:String,blocked:Boolean},emits:['busy-change','dirty-change','uploaded'],
 template:`<span v-if="allowed" class="payment-upload"><button v-write type="button" data-payment-upload-open @click="open" :disabled="blocked||busy||opened">上傳{{label}}</button><dialog ref="dialog" class="payment-upload-dialog" @cancel.prevent="close" @keydown.stop><header class="section-head"><h2>{{room}} 房｜上傳{{label}}</h2><button type="button" @click="close" :disabled="busy" aria-label="關閉上傳">關閉</button></header><div class="payment-upload-content"><p>歸檔：{{year}}／{{folderLabel}}／{{String(month).padStart(2,'0')}}。保留舊圖片。</p><p v-if="readingDate">對應已儲存抄表日：{{readingDate}}</p><p>圖片自動縮小，請確認文字清楚。{{meter?'不辨識或更改電表度數、抄表日期與電費。':'上傳並配對不代表已核對收款，也不會填寫金額或日期。'}}</p><p role="status" aria-live="polite">{{message}}</p><section v-if="leaveWarning" role="alert"><p>關閉選圖預覽後，已建立檔案與後端待核對記錄仍保留。請稍後核對，勿重複上傳。</p><button type="button" @click="leaveWarning=false">繼續核對</button><button type="button" @click="discardPreview">關閉預覽，稍後核對</button></section><label v-if="!uncertain">選擇圖片／拍照<input type="file" accept="image/jpeg,image/png,image/webp" multiple @change="choose" :disabled="busy||!ready||blocked"></label><div class="payment-upload-previews"><figure v-for="(image,index) in images" :key="index"><img :src="image" :alt="room+' 房待上傳圖片 '+(index+1)"><figcaption>第 {{index+1}} 張｜約 {{size(image)}} KB</figcaption></figure></div><button v-if="uncertain" type="button" @click="readBack" :disabled="busy">讀回核對上傳結果</button></div><footer><button v-write type="button" class="primary" data-payment-upload-confirm @click="confirm" :disabled="busy||blocked||!ready||!images.length||uncertain">確認儲存並上傳到 {{room}} 房</button></footer></dialog></span>`,
 setup(props,{emit}){
  const dialog=ref(null),opened=ref(false),busy=ref(false),ready=ref(false),uncertain=ref(false),images=ref([]),message=ref(''),leaveWarning=ref(false);
  const allowed=computed(()=>window.RentalAccess?.canWrite===true&&!window.RentalDemo&&(meter?api.meterUploadEnabled?.value:api.uploadEnabled?.value)===true&&typeof api[stateMethod]==='function'&&typeof api[uploadMethod]==='function');
  let alive=true,version='',requestId='',scope='',returnFocus;
  const scopeNow=()=>JSON.stringify([window.RentalPropertyContext?.id||'default',props.year,props.month,props.room,props.readingDate||'']);
  const current=()=>alive&&window.RentalAccess?.canWrite===true&&!window.RentalDemo&&allowed.value&&scope===scopeNow();
  function working(value){busy.value=value;emit('busy-change',value);}
  function mark(value){opened.value=value;emit('dirty-change',value);}
  const size=s=>Math.round(s.length*.75/1024);
  function validate(result){if(!result||typeof result.version!=='string'||!Array.isArray(result.selection?.fileIds)||typeof result.operation?.status!=='string')throw Error('上傳狀態格式不正確');return result;}
  async function open(){
   if(!allowed.value||props.blocked||busy.value||opened.value)return;
   returnFocus=document.activeElement;scope=scopeNow();images.value=[];uncertain.value=false;ready.value=false;leaveWarning.value=false;requestId=crypto.randomUUID();message.value='正在核對房間與既有配對……';mark(true);
   await nextTick();dialog.value?.showModal?.();dialog.value?.setAttribute('open','');working(true);
   try{const state=validate(await api[stateMethod](props.year,props.month,props.room));if(!current())throw Error('房產或月份已改變，請關閉後重新開啟。');
    if(state.pending){uncertain.value=true;requestId=state.operation.requestId||requestId;throw Error('本房本月有上傳結果待核對，請勿重送。');}
    if(meter&&state.readingDate!==props.readingDate)throw Error('已儲存抄表日期不一致，請先重新讀取。');
    if(state.legacyNames)throw Error('原圖片仍以檔名配對，請先核對並儲存原圖片配對，再上傳。');
    version=state.version;ready.value=true;message.value=(meter?'每次一張電表照片':'每次最多三張')+'，每張原圖 10 MB 以內；確認儲存後才會上傳。';
   }catch(e){if(alive)message.value=e.message;}finally{if(alive)working(false);}
  }
  async function choose(event){
   const files=[...(event.target.files||[])];event.target.value='';if(!current()||props.blocked||busy.value||uncertain.value||!ready.value||!files.length)return;
   if(files.length>maxImages){message.value=meter?'電表每次一張，尚未上傳。':'每次最多三張，尚未上傳。';return;}
   working(true);const next=[];
   try{for(const file of files){
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10*1024*1024)throw Error('請選擇 10 MB 以內的 JPG、PNG 或 WebP；HEIC 請先轉檔。');
    let bitmap,canvas;try{bitmap=await createImageBitmap(file);if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>40000000)throw Error('圖片尺寸過大，請先裁切。');
     canvas=document.createElement('canvas');let encoded,ok=false;
     for(const limit of [1600,1280,1024]){const scale=Math.min(1,limit/bitmap.width,limit/bitmap.height);canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext('2d');if(!ctx)throw Error('無法處理圖片');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      for(const quality of [.85,.75,.65,.55,.45]){encoded=canvas.toDataURL('image/webp',quality);if(!encoded.startsWith('data:image/webp;base64,'))encoded=canvas.toDataURL('image/jpeg',quality);if(/^data:image\/(?:webp|jpeg);base64,/.test(encoded)&&encoded.length<=246000){ok=true;break;}}if(ok)break;
     }if(!ok)throw Error('壓縮後仍太大，請裁切再選取。');next.push(encoded);
    }finally{bitmap?.close();if(canvas)canvas.width=canvas.height=0;}
   }if(current()){images.value=next;message.value='已縮小 '+next.length+' 張，請檢查文字清楚度；尚未上傳。';}}
   catch(e){if(alive)message.value=e.message;}finally{if(alive)working(false);}
  }
  function finish(result){images.value=[];ready.value=false;uncertain.value=false;leaveWarning.value=false;mark(false);dialog.value?.close?.();dialog.value?.removeAttribute('open');returnFocus?.focus?.({preventScroll:true});emit('uploaded',result);}
  async function confirm(){
   if(!current()||props.blocked||busy.value||uncertain.value||!ready.value||!images.value.length)return;
   working(true);message.value='正在上傳並配對，請勿重複送出……';
   try{const result=validate(await api[uploadMethod](props.year,props.month,props.room,[...images.value],version,requestId));if(!current())throw Error('上傳後房產或月份已改變，請回原月份核對。');
    if(result.requestId!==requestId||result.operation.status!=='COMPLETE'||result.pending)throw Error('上傳回應須讀回核對');
    working(false);finish(result);
   }catch(e){if(alive){if(e.code==='PAYMENT_UPLOAD_NOT_SAVED'){ready.value=false;message.value='尚未上傳：'+e.message+' 請關閉後重新核對。';}else{uncertain.value=true;message.value='上傳結果待核對，圖片保留；請按讀回核對，不會自動重送。';}}}finally{if(alive&&busy.value)working(false);}
  }
  async function readBack(){
   if(!current()||busy.value||!uncertain.value)return;working(true);
   try{const state=validate(await api[stateMethod](props.year,props.month,props.room,requestId));if(!current())return;
    if(state.operation.status==='COMPLETE'&&state.operation.requestId===requestId&&!state.pending){working(false);finish(state);}
    else message.value='尚未確認上傳完整完成，已建立 '+(state.operation.createdCount||0)+' 個檔案；請保留畫面並核對後端，不會重送。';
   }catch(e){if(alive)message.value='讀回失敗：'+e.message;}finally{if(alive&&busy.value)working(false);}
  }
  function close(){if(busy.value)return;if(uncertain.value){leaveWarning.value=true;return;}discardPreview();}
  function discardPreview(){if(busy.value)return;images.value=[];ready.value=false;leaveWarning.value=false;uncertain.value=false;mark(false);dialog.value?.close?.();dialog.value?.removeAttribute('open');returnFocus?.focus?.({preventScroll:true});}
  watch(()=>[props.year,props.month,props.room,props.readingDate,window.RentalPropertyContext?.id],()=>{if(opened.value){ready.value=false;message.value='房產或月份已改變，請回原範圍核對。';}});
  onBeforeUnmount(()=>{alive=false;images.value=[];dialog.value?.close?.();emit('busy-change',false);emit('dirty-change',false);});
  return{meter,label,folderLabel,maxImages,allowed,dialog,opened,busy,ready,uncertain,images,message,leaveWarning,size,open,choose,confirm,readBack,close,discardPreview};
 }};
};
