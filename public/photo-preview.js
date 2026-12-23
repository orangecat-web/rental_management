/** Private, single-image preview. No prefetch, persistence, embeds or Drive navigation. */
window.RentalPhotoPreview=(()=>{
  let active=null;
  function create(){
    let generation=0,dialog=null,origin=null;
    function close(){
      generation++;
      if(dialog){dialog.querySelector('img')?.removeAttribute('src');dialog.remove();dialog=null;}
      if(active===close)active=null;
      if(origin?.isConnected)origin.focus({preventScroll:true});origin=null;
    }
    async function open(title,read,options={}){
      active?.();close();active=close;
      const ticket=generation,property=window.RentalPropertyContext?.id;
      origin=document.activeElement;
      dialog=document.createElement('dialog');dialog.className='rental-photo-dialog';dialog.setAttribute('aria-label',title);
      const header=document.createElement('header'),heading=document.createElement('h2'),button=document.createElement('button'),message=document.createElement('p');
      heading.textContent=title;button.type='button';button.textContent='關閉';button.setAttribute('aria-label','關閉圖片預覽');button.addEventListener('click',close);
      message.textContent='圖片載入中……';message.setAttribute('role','status');header.append(heading,button);const content=document.createElement('div');content.className='rental-photo-content';content.append(message);dialog.append(header,content);
      dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
      dialog.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();close();}});
      dialog.addEventListener('click',event=>{if(event.target===dialog)close();});
      let zoom=1,imageNode=null;
      if(options.zoom){const toolbar=document.createElement('div');toolbar.className='receipt-preview-toolbar';
        for(const [label,handler] of [['上一張',options.previous],['下一張',options.next],['放大',()=>{zoom=Math.min(3,zoom+.5);if(imageNode)imageNode.style.width=(zoom*100)+'%';}],['縮小',()=>{zoom=Math.max(1,zoom-.5);if(imageNode)imageNode.style.width=(zoom*100)+'%';}]]){const control=document.createElement('button');control.type='button';control.textContent=label;control.disabled=!handler;control.addEventListener('click',()=>handler?.());toolbar.append(control);}dialog.insertBefore(toolbar,content);
      }
      let gallery=null;
      if(Number.isInteger(options.total)&&options.total>0){gallery=document.createElement('footer');gallery.className='photo-gallery';const count=document.createElement('p');count.textContent='第 '+((options.index||0)+1)+' 張／共 '+options.total+' 張';gallery.append(count);const choices=document.createElement('div');choices.className='photo-gallery-choices';for(let i=0;i<options.total;i++){const choice=document.createElement('button');choice.type='button';choice.textContent='▧ '+(i+1);choice.setAttribute('aria-label','查看第 '+(i+1)+' 張圖片');choice.setAttribute('aria-pressed',String(i===(options.index||0)));choice.disabled=!options.onSelect;choice.addEventListener('click',()=>options.onSelect?.(i));choices.append(choice);}gallery.append(choices);}
      let imageLoaded=false,confirmButton=null,choice=null,confirmBusy=false;
      const allowed=()=>typeof options.canConfirm!=='function'||options.canConfirm();
      const updateConfirm=()=>{if(confirmButton)confirmButton.disabled=!imageLoaded||confirmBusy||!choice||!allowed();};
      if(typeof options.onConfirm==='function'){
        const footer=document.createElement('footer');footer.className='rental-photo-actions';
        const help=document.createElement('p');help.textContent=options.confirmHelp||'確認後加入配對草稿，仍需返回對帳頁儲存。';footer.append(help);
        const choices=Array.isArray(options.choices)?options.choices:[];
        if(choices.length===1){choice=choices[0].value;const target=document.createElement('strong');target.textContent='配對房間：'+choices[0].label;footer.append(target);}
        else {const label=document.createElement('label'),select=document.createElement('select'),empty=document.createElement('option');label.textContent='配對房間';select.setAttribute('aria-label','圖片配對房間');empty.value='';empty.textContent=choices.length?'請選擇房間':'尚無可配對房間，請先重新讀取既有配對';select.append(empty);for(const item of choices){const option=document.createElement('option');option.value=item.value;option.textContent=item.label;select.append(option);}select.addEventListener('change',()=>{choice=select.value;updateConfirm();});label.append(select);footer.append(label);}
        confirmButton=document.createElement('button');confirmButton.type='button';confirmButton.className='rental-photo-confirm';confirmButton.textContent='確認加入配對';confirmButton.disabled=true;
        confirmButton.addEventListener('click',async()=>{
          if(!imageLoaded||confirmBusy||!choice||!allowed()){updateConfirm();return;}
          if(property!==window.RentalPropertyContext?.id){close();return;}
          confirmBusy=true;updateConfirm();
          try{await options.onConfirm(choice);if(ticket!==generation||!dialog)return;close();options.afterConfirm?.();}
          catch(error){if(ticket===generation&&dialog)message.textContent=error.message||'未加入配對，請回到對帳頁重新核對。';}
          finally{confirmBusy=false;updateConfirm();}
        });footer.append(confirmButton);dialog.append(footer);
      }
      document.body.append(dialog);
      if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
      button.focus();
      try{
        const data=await read();
        if(ticket!==generation||!dialog)return;
        if(property!==window.RentalPropertyContext?.id){close();return;}
        if(typeof data!=='string'||!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data))throw Error('圖片回應格式不正確。');
        const image=document.createElement('img');image.alt=title;
        image.addEventListener('load',()=>{if(ticket===generation&&dialog){imageLoaded=true;updateConfirm();}});
        image.addEventListener('error',()=>{if(ticket===generation&&dialog){imageLoaded=false;updateConfirm();image.removeAttribute('src');image.remove();message.textContent='圖片無法顯示，請關閉後再點選連結重試。';}});
        image.src=data;imageNode=image;message.textContent='';if(options.zoom){const pan=document.createElement('div');pan.className='receipt-preview-pan';image.style.width='100%';image.style.maxWidth='none';pan.append(image);content.append(pan);}else content.append(image);if(gallery)dialog.insertBefore(gallery,confirmButton?confirmButton.parentElement:null);
      }catch(error){if(ticket===generation&&dialog)message.textContent='無法預覽：'+error.message;}
    }
    return {open,close};
  }
  const close=()=>active?.();window.addEventListener('pagehide',close);
  document.addEventListener('submit',event=>{if(event.target.action?.includes('/auth/logout'))close();},true);
  return {create,close};
})();
