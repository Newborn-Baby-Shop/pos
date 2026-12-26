function createCheckoutLoyalty(total,initialCustomer,onChange){
  let customer=initialCustomer,redeemed=0;
  const box=document.getElementById('checkoutLoyalty');
  function change(value){const old=redeemed;redeemed=value;if(old!==value)onChange(old,value)}
  function draw(){
    if(!customer){box.innerHTML='<p class="muted" style="font-size:11px">Select a customer to earn or redeem loyalty points.</p>';return}
    const points=PosLoyalty.balance(customer),usedToday=PosLoyalty.redeemedOnDay(customer,state.sales),cap=total>=1000&&!usedToday?Math.min(150,Math.max(0,points)):0;
    box.innerHTML='<div class="card" style="padding:12px;margin:12px 0"><b>Loyalty points · '+points+'</b><p class="muted" style="font-size:11px">Earn 100 points per ৳1,000 spent. Each redeemed point gives ৳1 off. Purchases using points earn no points.</p>'+
      (cap>=100?'<p class="muted" style="font-size:11px">Use 100 to '+cap+' points for a discount, or save them for later.</p><div class="toolbar"><input class="field" id="loyaltyAmount" type="number" min="100" max="'+cap+'" step="1" value="'+cap+'" aria-label="Points to redeem"><button class="btn secondary" type="button" id="useLoyalty">Use points</button><button class="btn ghost" type="button" id="saveLoyalty">Save points</button></div><div id="loyaltyStatus" class="product-sub">Points saved for later.</div>':
      '<p class="muted" style="font-size:11px">'+(usedToday?'Points have already been redeemed today.':'Redemption requires at least 100 points and a purchase of at least ৳1,000 before points are applied.')+'</p>')+'</div>';
    if(cap<100)return;
    const input=box.querySelector('#loyaltyAmount'),status=box.querySelector('#loyaltyStatus');
    box.querySelector('#useLoyalty').onclick=()=>{if(!input.reportValidity())return;change(Number(input.value));status.textContent=money(redeemed)+' discount applied.'};
    box.querySelector('#saveLoyalty').onclick=()=>{change(0);status.textContent='Points saved for later.'};
    input.oninput=()=>{if(redeemed){change(0);status.textContent='Select Use points to apply the new amount.'}};
  }
  draw();
  return {redeemed:()=>redeemed,setCustomer(next){if((customer?.id||'')===(next?.id||''))return;customer=next;change(0);draw()}};
}
async function applyLocalLoyalty(sale,previous,customer){
  if(sale.loyaltyVersion!==1)return;
  const account=customer||state.customers.find(c=>c.id===sale.customerId);
  if(!account)throw Error('Loyalty customer is missing');
  const change=PosLoyalty.prepare({customers:[account],sales:state.sales},sale,previous);
  if(change.error)throw Error(change.error);
  PosLoyalty.commit(change);
  await put('customers',account,true);
}
function receiptLoyaltyBalance(sale){
  if(sale.loyaltyVersion!==1)return '';
  const snapshot=sale.loyaltyBalanceAfter;
  const customer=state.customers.find(c=>c.id===sale.customerId);
  if(snapshot==null&&!customer)return '';
  const label=snapshot==null?'Current points balance':'Points balance after sale';
  const points=snapshot==null?PosLoyalty.balance(customer):Number(snapshot);
  return '<div class="total-row"><span>'+label+'</span><b>'+points+'</b></div>';
}
