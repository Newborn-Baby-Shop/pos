(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.PosLoyalty=api;
})(globalThis,function(){
  const cents=n=>Math.round(Number(n||0)*100);
  const balance=customer=>Math.trunc(Number(customer?.loyaltyPoints||0));
  const earned=total=>Math.floor(Math.max(0,cents(total))/100000)*100;
  function dayKey(timestamp){
    const date=new Date(timestamp);
    if(!Number.isFinite(date.getTime()))return '';
    const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
    const part=type=>parts.find(p=>p.type===type)?.value||'';
    return [part('year'),part('month'),part('day')].join('-');
  }
  function redeemedOnDay(customer,sales=[],day=dayKey(Date.now())){
    return (customer?.loyaltyRedeemDates||[]).includes(day)||sales.some(s=>s.customerId===customer?.id&&Number(s.loyaltyRedeemed||0)>0&&dayKey(s.createdAt)===day);
  }
  function hydrate(tables){
    if(!tables)return;
    for(const sale of tables.sales||[]){
      if(Number(sale.loyaltyRedeemed||0)<=0)continue;
      const customer=(tables.customers||[]).find(c=>c.id===sale.customerId),day=dayKey(sale.createdAt);
      if(customer&&day)customer.loyaltyRedeemDates=[...new Set([...(customer.loyaltyRedeemDates||[]),day])];
    }
  }
  const eligibleSpend=sale=>sale?.loyaltyVersion===1&&sale.loyaltyEarnEligible!==false?cents(sale.total):0;
  function normalize(sale){
    if(sale.loyaltyVersion!==1)return sale;
    const redeemed=Number(sale.loyaltyRedeemed||0);
    const items=sale.items||[],gross=items.reduce((n,i)=>n+cents(i.price)*Number(i.qty||0),0);
    const returned=items.reduce((n,i)=>n+cents(i.price)*Number(i.returnedQty||0),0);
    sale.loyaltyRestored=gross>0?Math.min(redeemed,Math.floor(redeemed*returned/gross+1e-9)):0;
    return sale;
  }
  function prepare(tables,sale,previous){
    if(sale.loyaltyVersion!==1){
      if(previous?.loyaltyVersion===1)return {error:'Loyalty details are missing from this invoice'};
      return {};
    }
    const customer=(tables.customers||[]).find(c=>c.id===sale.customerId);
    if(!customer)return {error:'Loyalty customer is missing'};
    const redeemed=Number(sale.loyaltyRedeemed||0);
    if(!Number.isInteger(redeemed)||redeemed<0||redeemed>150||(redeemed>0&&redeemed<100))return {error:'Redemption must be between 100 and 150 points'};
    if(!Number.isFinite(Number(sale.total))||Number(sale.total)<0||cents(sale.discount)<redeemed*100)return {error:'Invalid loyalty discount'};
    if(previous){
      if(previous.loyaltyVersion!==1||previous.customerId!==sale.customerId||Number(previous.loyaltyRedeemed||0)!==redeemed)return {error:'Loyalty details cannot be changed'};
      const signature=s=>JSON.stringify((s.items||[]).map(i=>[i.productId,i.batchId||null,i.qty,i.price]));
      if(signature(previous)!==signature(sale)||cents(previous.discount)!==cents(sale.discount)||cents(sale.total)>cents(previous.total)||cents(sale.returnedTotal)<cents(previous.returnedTotal))return {error:'Use a return to change a loyalty invoice'};
    }else{
      if(redeemed>0&&cents(sale.total)+redeemed*100<100000)return {error:'Redemption requires a purchase of at least ৳1,000 before points are applied.'};
      if(redeemed>Math.max(0,balance(customer)))return {error:'Loyalty balance changed. Review the redemption.'};
      if(redeemed>0&&redeemedOnDay(customer,tables.sales||[],dayKey(sale.createdAt)))return {error:'This customer has already redeemed points today.'};
    }
    // Keep the original rule on older invoices when processing returns.
    sale.loyaltyEarnEligible=previous?previous.loyaltyEarnEligible!==false:redeemed===0;
    sale.loyaltyRuleVersion=previous?Number(previous.loyaltyRuleVersion||1):2;
    normalize(sale);
    const oldSpend=Math.max(0,Math.trunc(Number(customer.loyaltySpendCents||0)));
    const spend=Math.max(0,oldSpend+eligibleSpend(sale)-eligibleSpend(previous));
    const oldCycle=customer.loyaltyCycleSpendCents==null?oldSpend%10000:Math.max(0,Math.trunc(Number(customer.loyaltyCycleSpendCents)));
    const cycle=sale.loyaltyRuleVersion===2?Math.max(0,oldCycle+eligibleSpend(sale)-eligibleSpend(previous)):oldCycle;
    const earnedDelta=sale.loyaltyRuleVersion===2
      ?(Math.floor(cycle/100000)-Math.floor(oldCycle/100000))*100
      :Math.floor(spend/10000)-Math.floor(oldSpend/10000);
    const oldRestored=previous?.loyaltyVersion===1?normalize({...previous}).loyaltyRestored:0;
    sale.loyaltyEarned=previous?Math.max(0,Number(previous.loyaltyEarned||0)+earnedDelta):earnedDelta;
    const delta=earnedDelta+sale.loyaltyRestored-oldRestored-(previous?0:redeemed);
    sale.loyaltyBalanceAfter=balance(customer)+delta;
    const redeemDates=[...new Set([...(customer.loyaltyRedeemDates||[]),...(!previous&&redeemed>0?[dayKey(sale.createdAt)]:[])].filter(Boolean))];
    return {customer,delta,spend,cycle,redeemDates};
  }
  function commit(change){if(change.customer){change.customer.loyaltyPoints=balance(change.customer)+change.delta;change.customer.loyaltySpendCents=change.spend;change.customer.loyaltyCycleSpendCents=change.cycle;change.customer.loyaltyRedeemDates=change.redeemDates}}
  return {balance,earned,dayKey,redeemedOnDay,hydrate,normalize,prepare,commit};
});
