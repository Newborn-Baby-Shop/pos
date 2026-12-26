let customerDisplayWindow=null,displaySession='',displayChannel=null,displayConnected=false,displayRestoreAttempted=false,displayTimer=null,displayClosedTimer=null;
let customerDisplayPayload={type:'customer-display-cart',store:'NEWBORN',items:[],subtotal:0,discount:0,total:0};
const displayPrefix='northstar-customer-display:',displayPrefsKey='northstar-customer-display-preferences';
function readDisplayPrefs(){try{return JSON.parse(localStorage.getItem(displayPrefsKey)||'{}')}catch{return {}}}
function saveDisplayPrefs(prefs){try{localStorage.setItem(displayPrefsKey,JSON.stringify(prefs))}catch{}}
function displayWrite(key,value){try{localStorage.setItem(key,JSON.stringify(value))}catch{}}
function displayRemove(key){try{localStorage.removeItem(key)}catch{}}
function displayOrigin(){return location.protocol==='file:'||location.origin==='null'?'*':location.origin}
function displayOriginMatches(origin){return location.protocol==='file:'?(origin==='null'||origin==='file://'):origin===location.origin}
function sendDisplayMessage(data){
  if(location.protocol==='file:'){
    if(customerDisplayWindow&&!customerDisplayWindow.closed)try{customerDisplayWindow.postMessage(data,displayOrigin())}catch{}
    return;
  }
  if(!displaySession)return;
  const packet={data,nonce:Date.now()+Math.random()};
  displayWrite(displayPrefix+displaySession,packet);
  try{displayChannel?.postMessage(packet)}catch{}
}
function sendCustomerDisplay(){sendDisplayMessage(customerDisplayPayload)}
function updateCustomerDisplayButton(){
  const button=document.getElementById('customerDisplayToggle');if(!button)return;
  button.textContent=displayConnected?'Turn off customer display':readDisplayPrefs().enabled?'Reopen customer display':'Turn on customer display';
  button.setAttribute('aria-pressed',String(displayConnected));
}
function validDisplayPlacement(p){
  return p&&[p.left,p.top,p.width,p.height].every(Number.isFinite)&&p.width>=400&&p.height>=300&&p.width<=10000&&p.height<=10000;
}
function receiveDisplayStatus(message){
  if(!message||!displaySession)return;
  if(message.type==='customer-display-ready'||message.type==='customer-display-heartbeat'){
    displayConnected=true;clearTimeout(displayTimer);clearTimeout(displayClosedTimer);
    const prefs=readDisplayPrefs();
    if(validDisplayPlacement(message.placement)){
      const a=prefs.placement,b=message.placement;
      if(!a||['left','top','width','height'].some(k=>a[k]!==b[k])){prefs.placement=b;saveDisplayPrefs(prefs)}
    }
    updateCustomerDisplayButton();
    if(message.type==='customer-display-ready')sendCustomerDisplay();
  }else if(message.type==='customer-display-closed'){
    // A browser shutdown may close both windows. Only remember a manual close
    // if the POS remains open long enough to handle it.
    clearTimeout(displayClosedTimer);displayClosedTimer=setTimeout(()=>stopCustomerDisplay(true),2000);
  }
}
function connectDisplaySession(session){
  displayChannel?.close();displayChannel=null;displaySession=session;displayConnected=false;
  if(location.protocol!=='file:'){
    try{displayChannel=new BroadcastChannel(displayPrefix+session);displayChannel.onmessage=e=>receiveDisplayStatus(e.data)}catch{}
  }
}
function openDisplayWindow(){
  const prefs=readDisplayPrefs(),p=prefs.placement;
  const url=new URL('customer-display.html',location.href);
  if(location.protocol!=='file:')url.hash='session='+encodeURIComponent(displaySession);
  const features=validDisplayPlacement(p)
    ?'popup=yes,left='+Math.round(p.left)+',top='+Math.round(p.top)+',width='+Math.round(p.width)+',height='+Math.round(p.height)
    :'popup=yes,width=1000,height=720';
  try{customerDisplayWindow=window.open(url.href,'northstarCustomerDisplay'+displaySession,features)}catch{customerDisplayWindow=null}
  return Boolean(customerDisplayWindow);
}
function stopCustomerDisplay(rememberOff){
  clearTimeout(displayTimer);clearTimeout(displayClosedTimer);
  if(displaySession)sendDisplayMessage({type:'customer-display-off'});
  if(customerDisplayWindow&&!customerDisplayWindow.closed)try{customerDisplayWindow.close()}catch{}
  if(location.protocol!=='file:'&&displaySession){
    const key=displayPrefix+displaySession;displayRemove(key);displayRemove(key+':status');
  }
  displayChannel?.close();displayChannel=null;customerDisplayWindow=null;displaySession='';displayConnected=false;
  const prefs=readDisplayPrefs();delete prefs.session;if(rememberOff)prefs.enabled=false;saveDisplayPrefs(prefs);
  updateCustomerDisplayButton();
}
function beginDisplaySession(){
  const prefs=readDisplayPrefs(),session=prefs.session||globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
  prefs.enabled=true;prefs.session=session;saveDisplayPrefs(prefs);connectDisplaySession(session);
}
function restoreCustomerDisplay(){
  if(displayRestoreAttempted)return;
  displayRestoreAttempted=true;
  const prefs=readDisplayPrefs();if(!prefs.enabled)return;
  customerDisplayPayload={type:'customer-display-cart',store:state.settings.storeName||'NEWBORN',items:[],subtotal:0,discount:0,total:0};
  beginDisplaySession();
  // A display left open during a page reload can reconnect without a new popup.
  sendDisplayMessage({type:'customer-display-probe'});
  displayTimer=setTimeout(()=>{
    if(displayConnected)return;
    openDisplayWindow();
    displayTimer=setTimeout(()=>{updateCustomerDisplayButton()},5000);
  },1200);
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
    if(displayConnected){event.preventDefault();stopCustomerDisplay(true);return}
    clearTimeout(displayTimer);
    if(!displaySession)beginDisplaySession();
    const opened=openDisplayWindow();
    if(opened||location.protocol==='file:')event.preventDefault();
    else if(button.tagName==='A'){
      // A normal link remains available when the browser rejects window.open.
      const url=new URL('customer-display.html',location.href);url.hash='session='+encodeURIComponent(displaySession);button.href=url.href;
    }
    sendCustomerDisplay();updateCustomerDisplayButton();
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
  if(customerDisplayWindow&&event.source===customerDisplayWindow&&displayOriginMatches(event.origin)){receiveDisplayStatus(event.data)}
});
window.addEventListener('storage',event=>{
  if(displaySession&&event.key===displayPrefix+displaySession+':status'&&event.newValue)try{receiveDisplayStatus(JSON.parse(event.newValue).data)}catch{}
});
window.addEventListener('beforeunload',()=>{clearTimeout(displayClosedTimer);if(displaySession)sendDisplayMessage({type:'customer-display-paused'})});
document.getElementById('logoutBtn')?.addEventListener('click',()=>{stopCustomerDisplay(false);displayRestoreAttempted=false});
setInterval(()=>{if(location.protocol==='file:'&&customerDisplayWindow?.closed&&displayConnected)stopCustomerDisplay(true)},5000);
