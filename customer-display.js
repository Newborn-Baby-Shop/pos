let customerDisplayWindow=null;
let customerDisplayPayload={type:'customer-display-cart',store:'NEWBORN',items:[],subtotal:0,discount:0,total:0};
function customerDisplayTarget(){return location.protocol==='file:'||location.origin==='null'?'*':location.origin}
function customerDisplaySameOrigin(origin){return location.protocol==='file:'?(origin==='null'||origin==='file://'):origin===location.origin}
function sendCustomerDisplay(){
  if(customerDisplayWindow&&!customerDisplayWindow.closed){
    try{customerDisplayWindow.postMessage(customerDisplayPayload,customerDisplayTarget())}catch{}
  }
}
function updateCustomerDisplayButton(){
  const button=document.getElementById('customerDisplayToggle');if(!button)return;
  const open=Boolean(customerDisplayWindow&&!customerDisplayWindow.closed);
  button.textContent=open?'Turn off customer display':'Turn on customer display';
  button.setAttribute('aria-pressed',String(open));
}
function closeCustomerDisplay(){
  if(customerDisplayWindow&&!customerDisplayWindow.closed)customerDisplayWindow.close();
  customerDisplayWindow=null;updateCustomerDisplayButton();
}
function bindCustomerDisplayButton(){
  const button=document.getElementById('customerDisplayToggle');if(!button)return;
  updateCustomerDisplayButton();
  button.onclick=()=>{
    if(customerDisplayWindow&&!customerDisplayWindow.closed){closeCustomerDisplay();return}
    const url=new URL('customer-display.html',location.href).href;
    customerDisplayWindow=window.open(url,'northstarCustomerDisplay','popup,width=1000,height=720');
    if(!customerDisplayWindow){toast('Allow pop-ups to open the customer display');return}
    updateCustomerDisplayButton();sendCustomerDisplay();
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
  if(event.source===customerDisplayWindow&&customerDisplaySameOrigin(event.origin)&&event.data?.type==='customer-display-ready')sendCustomerDisplay();
});
window.addEventListener('beforeunload',closeCustomerDisplay);
document.getElementById('logoutBtn')?.addEventListener('click',closeCustomerDisplay);
setInterval(()=>{if(customerDisplayWindow?.closed){customerDisplayWindow=null;updateCustomerDisplayButton()}},1000);
