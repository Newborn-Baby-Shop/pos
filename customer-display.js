let customerDisplayWindow=null,displaySession='',displayChannel=null,displayConnected=false,displayActive=false,displayLastSeen=0,displayTimer=null;
let customerDisplayPayload={type:'customer-display-cart',store:'NEWBORN',items:[],subtotal:0,discount:0,total:0};
const displayPrefix='northstar-customer-display:';
function displayOrigin(){return location.protocol==='file:'||location.origin==='null'?'*':location.origin}
function displayOriginMatches(origin){return location.protocol==='file:'?(origin==='null'||origin==='file://'):origin===location.origin}
function displayWrite(key,value){try{localStorage.setItem(key,JSON.stringify(value))}catch{}}
function displayRemove(key){try{localStorage.removeItem(key)}catch{}}
function sendCustomerDisplay(){
  if(!displayActive)return;
  if(location.protocol==='file:'){
    if(customerDisplayWindow&&!customerDisplayWindow.closed)try{customerDisplayWindow.postMessage(customerDisplayPayload,displayOrigin())}catch{}
    return;
  }
  const packet={data:customerDisplayPayload,nonce:Date.now()+Math.random()};
  displayWrite(displayPrefix+displaySession,packet);
  try{displayChannel?.postMessage(packet)}catch{}
}
function updateCustomerDisplayButton(){
  const button=document.getElementById('customerDisplayToggle');if(!button)return;
  button.textContent=displayActive?(displayConnected?'Turn off customer display':'Cancel customer display'):'Turn on customer display';
  button.setAttribute('aria-pressed',String(displayActive));
}
function closeCustomerDisplay(){
  if(displayActive){
    if(location.protocol==='file:'){
      if(customerDisplayWindow&&!customerDisplayWindow.closed)customerDisplayWindow.close();
    }else if(displaySession){
      const key=displayPrefix+displaySession,packet={data:{type:'customer-display-off'},nonce:Date.now()+Math.random()};
      displayWrite(key,packet);try{displayChannel?.postMessage(packet)}catch{}
      displayRemove(key);displayRemove(key+':status');
    }
  }
  clearTimeout(displayTimer);displayChannel?.close();displayChannel=null;customerDisplayWindow=null;
  displaySession='';displayActive=false;displayConnected=false;updateCustomerDisplayButton();
}
function receiveDisplayStatus(message){
  if(!displayActive||!message)return;
  if(message.type==='customer-display-ready'||message.type==='customer-display-heartbeat'){
    displayConnected=true;displayLastSeen=Date.now();clearTimeout(displayTimer);updateCustomerDisplayButton();
    if(message.type==='customer-display-ready')sendCustomerDisplay();
  }else if(message.type==='customer-display-closed')closeCustomerDisplay();
}
function bindCustomerDisplayButton(){
  let button=document.getElementById('customerDisplayToggle');if(!button)return;
  if(location.protocol!=='file:'&&button.tagName!=='A'){
    const link=document.createElement('a');link.id=button.id;link.className=button.className;
    link.style.cssText='text-decoration:none;display:inline-flex;align-items:center';
    link.href=new URL('customer-display.html',location.href).href;link.target='_blank';link.rel='noopener';link.setAttribute('role','button');
    link.onkeydown=e=>{if(e.key===' '){e.preventDefault();link.click()}};button.replaceWith(link);button=link;
  }
  updateCustomerDisplayButton();
  button.onclick=event=>{
    if(displayActive){event.preventDefault();closeCustomerDisplay();return}
    if(location.protocol==='file:'){
      event.preventDefault();
      customerDisplayWindow=window.open(new URL('customer-display.html',location.href).href,'northstarCustomerDisplay','popup,width=1000,height=720');
      if(!customerDisplayWindow){toast('Could not open the customer display window');return}
      displayActive=true;updateCustomerDisplayButton();sendCustomerDisplay();return;
    }
    displaySession=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
    const key=displayPrefix+displaySession;
    try{displayChannel=new BroadcastChannel(key);displayChannel.onmessage=e=>receiveDisplayStatus(e.data)}catch{}
    displayActive=true;displayConnected=false;displayLastSeen=Date.now();
    button.href=new URL('customer-display.html#session='+encodeURIComponent(displaySession),location.href).href;
    sendCustomerDisplay();updateCustomerDisplayButton();
    displayTimer=setTimeout(()=>{if(displayActive&&!displayConnected){closeCustomerDisplay();toast('Customer display did not connect. Click to open it again.')}},15000);
    // Let the browser follow the real link in this click.
  };
}
function publishCustomerCart(cart,products,totals){
  customerDisplayPayload={type:'customer-display-cart',store:state.settings.storeName||'NEWBORN',items:cart.map(line=>{
    const p=products.find(x=>x.id===line.id);if(!p)return null;
    const price=Number(line.price??p.price??0),qty=Number(line.qty||0);
    return {name:p.name,qty,unit:p.unit||'pcs',price,amount:Math.round(price*qty*100)/100};
  }).filter(Boolean),subtotal:Number(totals.subtotal||0),discount:Number(totals.discount||0),total:Number(totals.total||0)};
  sendCustomerDisplay();
}
function completeCustomerDisplay(total){
  customerDisplayPayload={type:'customer-display-complete',store:state.settings.storeName||'NEWBORN',total:Number(total||0)};
  sendCustomerDisplay();
}
window.addEventListener('message',event=>{
  if(event.source===customerDisplayWindow&&displayOriginMatches(event.origin)&&event.data?.type==='customer-display-ready'){receiveDisplayStatus(event.data);sendCustomerDisplay()}
});
window.addEventListener('storage',event=>{
  if(displaySession&&event.key===displayPrefix+displaySession+':status'&&event.newValue)try{receiveDisplayStatus(JSON.parse(event.newValue).data)}catch{}
});
window.addEventListener('beforeunload',closeCustomerDisplay);
document.getElementById('logoutBtn')?.addEventListener('click',closeCustomerDisplay);
setInterval(()=>{
  if(location.protocol==='file:'&&customerDisplayWindow?.closed)closeCustomerDisplay();
  else if(displayActive&&displayConnected&&location.protocol!=='file:'&&Date.now()-displayLastSeen>180000)closeCustomerDisplay();
},5000);
