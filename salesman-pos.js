// Mobile barcode scanning and the shared salesman order queue.
let posCameraSession=null;
function stopPosCamera(clearPanel=true,keepSession=false) {
  const session=posCameraSession;
  if(!session)return;
  if(!keepSession)posCameraSession=null;
  try{session.reader?.reset()}catch{}
  const video=session.root.querySelector('video');
  const stream=session.stream||video?.srcObject;
  if(session.scanFrameId)cancelAnimationFrame(session.scanFrameId);
  if(stream)stream.getTracks().forEach(t=>t.stop());
  if(video)video.srcObject=null;
  if(clearPanel&&session.root.contains(session.panel))session.root.innerHTML='';
}
async function openPosCamera() {
  stopPosCamera();
  const root=document.getElementById('modalRoot');
  root.innerHTML='<div class="modal-backdrop"><div class="modal camera-panel" role="dialog" aria-label="Scan barcode"><h2>Scan barcode</h2><p class="muted">Point the rear camera at the product barcode.</p><video playsinline muted></video><p id="cameraStatus" role="status">Starting camera…</p><form id="cameraManual"><label>Enter barcode or SKU</label><div class="camera-entry"><input class="field" name="code" autocomplete="off" required><button class="btn">Find</button></div></form><div class="modal-actions"><button type="button" class="btn ghost" id="closeCamera">Close</button></div></div></div>';
  const panel=root.querySelector('.camera-panel'),status=panel.querySelector('#cameraStatus'),video=panel.querySelector('video');
  const session={root,panel,reader:null,stream:null,lastCode:'',lastAt:0};
  posCameraSession=session;
  const find=code=>{
    const value=String(code||'').trim();
    const normalizedBarcode=raw=>{const digits=String(raw||'').replace(/\D/g,'');return digits.length===13&&digits.startsWith('0')?digits.slice(1):digits};
    const product=state.products.find(p=>String(p.barcode||'')===value||normalizedBarcode(p.barcode)===normalizedBarcode(value)||String(p.sku||'').toLowerCase()===value.toLowerCase());
    if(!product){status.textContent='No matching product: '+value+'. Check the product barcode or enter its SKU.';return}
    stopPosCamera();addCart(product.id);
  };
  panel.querySelector('#closeCamera').onclick=stopPosCamera;
  panel.querySelector('#cameraManual').onsubmit=e=>{e.preventDefault();find(new FormData(e.target).get('code'))};
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia) {
    status.textContent='Camera needs a secure HTTPS connection and camera permission. Open the secure site address, or enter the code below.';return;
  }
  if(!window.ZXing?.BrowserMultiFormatReader&&!('BarcodeDetector' in window)) {
    status.textContent='Barcode scanner failed to load. Refresh the page, or enter the code below.';return;
  }
  try {
    status.textContent='Requesting camera access…';
    let stream;
    try {
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
    } catch(firstError) {
      if(firstError.name==='NotAllowedError'||firstError.name==='SecurityError'||firstError.name==='NotReadableError')throw firstError;
      stream=await navigator.mediaDevices.getUserMedia({video:true,audio:false});
    }
    if(posCameraSession!==session){stream.getTracks().forEach(t=>t.stop());return}
    session.stream=stream;video.srcObject=stream;await video.play();
    const onCode=code=>{
      if(posCameraSession!==session)return;
      const now=Date.now();
      if(code===session.lastCode&&now-session.lastAt<3000)return;
      session.lastCode=code;session.lastAt=now;find(code);
    };
    status.textContent='Camera ready. Hold the barcode in view and move slowly.';
    if('BarcodeDetector' in window) {
      let formats;
      try{formats=await BarcodeDetector.getSupportedFormats()}catch{}
      const wanted=['ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf'];
      const supported=wanted.filter(f=>!formats||formats.includes(f));
      const detector=new BarcodeDetector(supported.length?{formats:supported}:{});
      session.scanFrame=async()=>{
        if(posCameraSession!==session)return;
        if(video.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA) {
          try{const results=await detector.detect(video);if(results.length){onCode(results[0].rawValue);return}}catch{}
        }
        session.scanFrameId=requestAnimationFrame(session.scanFrame);
      };
      session.scanFrameId=requestAnimationFrame(session.scanFrame);
    } else {
      const reader=new ZXing.BrowserMultiFormatReader();session.reader=reader;
      reader.decodeFromStream(stream,video,(result,error)=>{
        if(posCameraSession!==session)return;
        try {
          if(result){onCode(result.getText());return}
          if(error&&!(error instanceof ZXing.NotFoundException)&&!(error instanceof ZXing.ChecksumException)&&!(error instanceof ZXing.FormatException))
            status.textContent='Camera is on. Center the barcode in the frame and hold steady.';
        } catch(decodeError) {
          console.warn('Barcode decoder:',decodeError);
          status.textContent='Scanner error. Close this window and try again, or enter the barcode below.';
        }
      }).catch(error=>{
        if(posCameraSession===session){
          console.warn('Barcode scanner startup:',error);
          status.textContent='Could not start barcode detection. Close and reopen the scanner, or enter the barcode below.';
        }
      });
    }
  } catch(error) {
    if(posCameraSession!==session)return;
    stopPosCamera(false,true);
    const messages={
      NotAllowedError:'Camera access is blocked. Allow camera access for this site in your browser settings, then try again.',
      SecurityError:'Camera access requires HTTPS. Open the POS using its secure HTTPS address.',
      NotFoundError:'No camera was found on this phone.',
      NotReadableError:'The camera is busy in another app. Close that app and try again.',
      OverconstrainedError:'No camera matches the requested settings. Try another browser camera.',
      AbortError:'The camera stopped while starting. Please try again.'
    };
    status.textContent=messages[error.name]||error.message||'Could not start the camera.';
    const existing=root.querySelector('#cameraError');
    if(existing)existing.textContent=status.textContent;
    else {
      const message=document.createElement('p');message.id='cameraError';message.setAttribute('role','alert');
      message.textContent=status.textContent;panel.insertBefore(message,panel.querySelector('#cameraManual'));
    }
    panel.querySelector('#cameraStatus').textContent='Camera unavailable';
  }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPosCamera()});
function isSalesmanRole() {return String(state.user?.role||'').toLowerCase()==='salesman'}
function canReviewPosDrafts() {return ['cashier','manager','admin'].includes(String(state.user?.role||'').toLowerCase())}
function pendingPosDrafts() {
  return (state.posDrafts||[]).filter(d=>d.status==='pending').sort((a,b)=>b.createdAt-a.createdAt);
}
function refreshPosDraftBadge() {
  const button=document.getElementById('reviewPosDrafts');
  if(button)button.textContent='Review pending ('+pendingPosDrafts().length+')';
}
async function submitSalesmanDraft() {
  if(!isSalesmanRole()||!state.cart.length){toast('Add products before submitting');return}
  const totals=cartTotals(),customer=state.customers.find(c=>c.id===document.getElementById('saleCustomer')?.value);
  const draft={id:uid(),status:'pending',createdAt:Date.now(),createdById:state.user.id,createdBy:state.user.name,
    cart:state.cart.map(l=>({...l})),discountValue:totals.discountValue,discountType:totals.discountType,
    customerId:customer?.id||'',total:totals.total};
  const button=document.getElementById('checkout');if(button)button.disabled=true;
  try {
    await put('posDrafts',draft);state.cart=[];state.discountValue=0;state.discountType='amount';state.posCustomerId='';
    await refresh();render();toast('Order submitted for review');
    if(!state.syncing)syncNow();
  } catch(error){toast(error.message||'Could not submit order');if(button)button.disabled=false}
}
function openPosDraftQueue() {
  const root=document.getElementById('modalRoot');
  const draw=()=>{
    const mine=isSalesmanRole(),drafts=mine?(state.posDrafts||[]).filter(d=>d.createdById===state.user.id).sort((a,b)=>b.createdAt-a.createdAt):pendingPosDrafts();
    root.innerHTML='<div class="modal-backdrop"><div class="modal draft-panel" role="dialog" aria-label="Pending orders"><h2>'+(mine?'My submitted orders':'Review pending orders')+'</h2><div class="draft-list">'+
      (drafts.map((d,i)=>'<div class="draft-row"><div><b>'+esc(d.createdBy||'Salesman')+'</b><div class="muted">'+esc(new Date(d.createdAt).toLocaleString())+' · '+esc(d.status)+' · '+money(d.total)+'</div><div class="muted">'+esc((d.cart||[]).map(l=>{const p=state.products.find(x=>x.id===l.id);return (p?.name||'Product')+' × '+l.qty}).join(', '))+'</div></div>'+
      (!mine&&d.status==='pending'?'<div class="draft-actions"><button type="button" class="btn" data-review-index="'+i+'">Review</button><button type="button" class="btn danger" data-cancel-index="'+i+'">Cancel order</button></div>':'')+'</div>').join('')||'<p class="muted">No orders to show.</p>')+
      '</div><div class="modal-actions"><button class="btn ghost" id="refreshDrafts" type="button">Refresh</button><button class="btn ghost" id="closeDrafts" type="button">Close</button></div></div></div>';
    root.querySelector('#closeDrafts').onclick=()=>root.innerHTML='';
    root.querySelector('#refreshDrafts').onclick=async()=>{await syncNow(true);if(root.querySelector('.draft-panel'))draw()};
    root.querySelectorAll('[data-review-index]').forEach(b=>b.onclick=()=>{
      const draft=drafts[Number(b.dataset.reviewIndex)];
      if(!draft||!canReviewPosDrafts())return;
      if(state.cart.length&&!confirm('Replace the current cart with this pending order?'))return;
      if(draft.cart.some(l=>!state.products.some(p=>p.id===l.id))){toast('An order product is no longer available');return}
      state.cart=draft.cart.map(l=>({...l}));state.discountValue=Number(draft.discountValue||0);
      state.discountType=draft.discountType||'amount';state.reviewedDraftId=draft.id;state.reviewedDraftOwner=state.user.id;
      state.posCustomerId=draft.customerId||'';
      root.innerHTML='';render();
      toast('Order loaded for review');
    });
    root.querySelectorAll('[data-cancel-index]').forEach(b=>b.onclick=async()=>{
      const draft=drafts[Number(b.dataset.cancelIndex)];
      if(!draft||draft.status!=='pending')return;
      if(!confirm('Cancel this pending order?'))return;
      b.disabled=true;
      try {
        const cancelled={...draft,status:'cancelled',cancelledAt:Date.now(),cancelledBy:state.user.name,cancelledById:state.user.id};
        await put('posDrafts',cancelled);
        await refresh();draw();
        if(!state.syncing)syncNow();
        toast('Pending order cancelled');
      } catch(error){toast(error.message||'Could not cancel order');b.disabled=false}
    });
  };
  draw();
}
async function finishPosDraftLocally(sale) {
  state.posCustomerId='';
  if(!sale.posDraftId)return;
  const draft=(state.posDrafts||[]).find(d=>d.id===sale.posDraftId);
  if(draft)await put('posDrafts',{...draft,status:'completed',saleId:sale.id,completedAt:Date.now(),reviewedBy:sale.cashier},true);
  state.reviewedDraftId=null;state.reviewedDraftOwner=null;
  state.posCustomerId='';
}
function refreshMobileCartButton() {
  const button=document.getElementById('mobileCartJump');
  if(button)button.textContent='View cart ('+state.cart.length+')';
}
function attachSalesmanTools(v) {
  if(state.posCartOwner&&state.posCartOwner!==state.user.id) {
    state.cart=[];state.discountValue=0;state.discountType='amount';state.posCustomerId='';
    state.reviewedDraftId=null;state.reviewedDraftOwner=null;drawCart();
  }
  state.posCartOwner=state.user.id;
  if(state.reviewedDraftOwner&&state.reviewedDraftOwner!==state.user?.id) {
    state.reviewedDraftId=null;state.reviewedDraftOwner=null;state.cart=[];
  }
  const toolbar=v.querySelector('.toolbar'),scan=document.createElement('button');
  scan.type='button';scan.className='btn secondary';scan.textContent='Scan with camera';scan.onclick=openPosCamera;toolbar.appendChild(scan);
  if(isSalesmanRole()||canReviewPosDrafts()) {
    const review=document.createElement('button');review.type='button';review.className='btn secondary';
    review.textContent=isSalesmanRole()?'My submitted orders':'Review pending ('+pendingPosDrafts().length+')';
    if(!isSalesmanRole())review.id='reviewPosDrafts';
    review.onclick=openPosDraftQueue;toolbar.appendChild(review);
  }
  const checkout=v.querySelector('#checkout'),hold=v.querySelector('#holdSale'),clear=v.querySelector('#clearCart');
  const customer=v.querySelector('#saleCustomer');
  if(customer){customer.value=state.posCustomerId||'';customer.onchange=()=>state.posCustomerId=customer.value}
  if(isSalesmanRole()) {
    checkout.textContent='Submit for review';checkout.onclick=submitSalesmanDraft;hold.hidden=true;
    const display=v.querySelector('#customerDisplayToggle');if(display)display.hidden=true;
  }
  const oldClear=clear.onclick;
  clear.onclick=e=>{state.reviewedDraftId=null;state.reviewedDraftOwner=null;state.posCustomerId='';if(customer)customer.value='';oldClear(e);v.querySelector('#reviewedDraftBanner')?.remove()};
  const jump=document.createElement('button');jump.type='button';jump.id='mobileCartJump';jump.className='btn mobile-cart-jump';
  jump.onclick=()=>v.querySelector('.cart')?.scrollIntoView({behavior:'smooth',block:'start'});
  v.appendChild(jump);refreshMobileCartButton();
  const back=document.createElement('button');back.type='button';back.className='btn ghost mobile-back-products';
  back.textContent='Back to products';back.onclick=()=>toolbar.scrollIntoView({behavior:'smooth',block:'start'});
  v.querySelector('.cart')?.prepend(back);
  if(state.reviewedDraftId&&canReviewPosDrafts()) {
    const banner=document.createElement('p');banner.id='reviewedDraftBanner';banner.className='muted';
    banner.textContent='Reviewing a pending order. Cancel review to return it to the queue.';
    v.querySelector('.cart')?.prepend(banner);
    const cancelReview=document.createElement('button');cancelReview.type='button';cancelReview.className='btn ghost';cancelReview.textContent='Cancel review';
    cancelReview.onclick=()=>{
      state.cart=[];state.discountValue=0;state.discountType='amount';state.reviewedDraftId=null;state.reviewedDraftOwner=null;state.posCustomerId='';
      render();toast('Review cancelled. The order is still pending.');
    };
    v.querySelector('.cart-actions')?.prepend(cancelReview);
  }
}
