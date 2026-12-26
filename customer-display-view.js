const formatMoney=n=>'৳'+Number(n||0).toLocaleString('en-BD',{minimumFractionDigits:2,maximumFractionDigits:2});
const items=document.getElementById('items'),summary=document.getElementById('summary');
const session=new URLSearchParams(location.hash.slice(1)).get('session');
const key=session?'northstar-customer-display:'+session:'';
let channel=null,stopped=false;
function displayOff(){
  stopped=true;items.replaceChildren();const message=document.createElement('div');message.className='empty';message.textContent='Customer display is off.';items.append(message);summary.classList.add('hidden');
  try{window.close()}catch{}
}
function showDisplay(data){
  if(!data)return;
  if(data.type==='customer-display-off'){displayOff();return}
  if(data.type==='customer-display-probe'){status('customer-display-ready');return}
  if(data.type==='customer-display-paused'){
    items.replaceChildren();const message=document.createElement('div');message.className='empty';message.textContent='Waiting for the POS.';items.append(message);summary.classList.add('hidden');return;
  }
  document.getElementById('storeName').textContent=data.store||'NEWBORN';
  if(data.type==='customer-display-complete'){
    items.replaceChildren();const message=document.createElement('div');message.className='empty thanks';message.textContent='Thank you for shopping!';items.append(message);
    summary.classList.remove('hidden');document.getElementById('subtotal').parentElement.classList.add('hidden');document.getElementById('discount').parentElement.classList.add('hidden');
    document.getElementById('totalLabel').textContent='Sale total';document.getElementById('total').textContent=formatMoney(data.total);return;
  }
  if(data.type!=='customer-display-cart')return;
  items.replaceChildren();
  for(const line of data.items||[]){
    const row=document.createElement('div');row.className='item';
    const detail=document.createElement('div'),name=document.createElement('b'),meta=document.createElement('small'),amount=document.createElement('span');
    name.textContent=line.name;meta.textContent=line.qty+' '+line.unit+' × '+formatMoney(line.price);amount.className='amount';amount.textContent=formatMoney(line.amount);
    detail.append(name,meta);row.append(detail,amount);items.append(row);
  }
  if(!data.items?.length){const empty=document.createElement('div');empty.className='empty';empty.textContent='Welcome. Ready for your order.';items.append(empty)}
  summary.classList.toggle('hidden',!data.items?.length);
  document.getElementById('subtotal').parentElement.classList.remove('hidden');document.getElementById('discount').parentElement.classList.remove('hidden');
  document.getElementById('subtotal').textContent=formatMoney(data.subtotal);document.getElementById('discount').textContent=formatMoney(data.discount);
  document.getElementById('totalLabel').textContent='Total';document.getElementById('total').textContent=formatMoney(data.total);
}
function status(type){
  const data={type,placement:displayPlacement()},packet={data,nonce:Date.now()+Math.random()};
  if(key){try{localStorage.setItem(key+':status',JSON.stringify(packet))}catch{}try{channel?.postMessage(data)}catch{}}
  else if(window.opener)window.opener.postMessage(data,location.protocol==='file:'||location.origin==='null'?'*':location.origin);
}
function displayPlacement(){
  return {left:Math.round(window.screenX),top:Math.round(window.screenY),width:Math.round(window.outerWidth),height:Math.round(window.outerHeight)};
}
let lastPlacement=JSON.stringify(displayPlacement());
function reportPlacement(){
  const current=JSON.stringify(displayPlacement());
  if(current!==lastPlacement){lastPlacement=current;status('customer-display-heartbeat')}
}
if(key){
  try{channel=new BroadcastChannel(key);channel.onmessage=e=>showDisplay(e.data?.data)}catch{}
  try{const packet=JSON.parse(localStorage.getItem(key)||'null');if(packet)showDisplay(packet.data)}catch{}
  window.addEventListener('storage',event=>{if(event.key===key&&event.newValue)try{showDisplay(JSON.parse(event.newValue).data)}catch{}});
  status('customer-display-ready');
  setInterval(()=>{if(!stopped)status('customer-display-heartbeat')},10000);
  setInterval(()=>{if(!stopped)reportPlacement()},1000);
  window.addEventListener('pagehide',()=>{status('customer-display-closed');channel?.close()});
}else{
  window.addEventListener('message',event=>{
    const sameOrigin=location.protocol==='file:'?(event.origin==='null'||event.origin==='file://'):event.origin===location.origin;
    if(event.source===window.opener&&sameOrigin)showDisplay(event.data);
  });
  if(window.opener)status('customer-display-ready');
  if(window.opener)setInterval(reportPlacement,1000);
}
