(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.PosLoyalty=api;
})(globalThis,function(){
  const cents=n=>Math.round(Number(n||0)*100);
  const balance=customer=>Math.trunc(Number(customer?.loyaltyPoints||0));
  const earned=total=>Math.floor(Math.max(0,cents(total))/10000);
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
    }
    // Keep the original rule on older invoices when processing returns.
    sale.loyaltyEarnEligible=previous?previous.loyaltyEarnEligible!==false:redeemed===0;
    normalize(sale);
    const oldSpend=Math.max(0,Math.trunc(Number(customer.loyaltySpendCents||0)));
    const spend=Math.max(0,oldSpend+eligibleSpend(sale)-eligibleSpend(previous));
    const earnedDelta=Math.floor(spend/10000)-Math.floor(oldSpend/10000);
    const oldRestored=previous?.loyaltyVersion===1?normalize({...previous}).loyaltyRestored:0;
    sale.loyaltyEarned=previous?Math.max(0,Number(previous.loyaltyEarned||0)+earnedDelta):earnedDelta;
    const delta=earnedDelta+sale.loyaltyRestored-oldRestored-(previous?0:redeemed);
    sale.loyaltyBalanceAfter=balance(customer)+delta;
    return {customer,delta,spend};
  }
  function commit(change){if(change.customer){change.customer.loyaltyPoints=balance(change.customer)+change.delta;change.customer.loyaltySpendCents=change.spend}}
  return {balance,earned,normalize,prepare,commit};
});
