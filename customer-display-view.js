const formatMoney=n=>'৳'+Number(n||0).toLocaleString('en-BD',{minimumFractionDigits:2,maximumFractionDigits:2});
const items=document.getElementById('items'),summary=document.getElementById('summary');
function showDisplay(data){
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
window.addEventListener('message',event=>{
  const sameOrigin=location.protocol==='file:'?(event.origin==='null'||event.origin==='file://'):event.origin===location.origin;
  if(event.source!==window.opener||!sameOrigin)return;
  if(event.data?.type==='customer-display-cart'||event.data?.type==='customer-display-complete')showDisplay(event.data);
});
if(window.opener)window.opener.postMessage({type:'customer-display-ready'},location.protocol==='file:'||location.origin==='null'?'*':location.origin);
