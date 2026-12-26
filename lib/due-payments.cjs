const cents=value=>Math.round(Number(value||0)*100);
function baseDueCents(sale){
  const due=sale.dueAmount!=null?cents(sale.dueAmount):sale.paymentMethod==='Due'?cents(sale.total)-cents(sale.amountReceived):0;
  const remaining=sale.amountReceived==null?cents(sale.total):cents(sale.total)-cents(sale.amountReceived)+cents(sale.changeDue);
  return Math.max(0,Math.min(due,remaining));
}
function saleHasPayments(tables,id){return (tables.duePayments||[]).some(p=>(p.allocations||[]).some(a=>a.saleId===id))}
function validateDuePayment(tables,payment){
  if(!payment||!payment.id||!payment.customerId||!Array.isArray(payment.methods)||!Array.isArray(payment.allocations))return 'Invalid due payment';
  if((tables.duePayments||[]).some(p=>p.id===payment.id))return 'Payment already exists';
  if(!(tables.customers||[]).some(c=>c.id===payment.customerId))return 'Customer is missing';
  const validAmount=x=>Number.isFinite(Number(x))&&cents(x)>0&&Math.abs(Number(x)*100-cents(x))<0.00001;
  if(!validAmount(payment.amount)||!payment.methods.length||!payment.allocations.length||payment.methods.some(m=>!['Cash','bKash','Nagad','Card','Bank transfer','Other'].includes(m.method)||!validAmount(m.amount)))return 'Invalid payment amounts or methods';
  if(payment.methods.reduce((n,m)=>n+cents(m.amount),0)!==cents(payment.amount))return 'Payment methods do not match the total';
  const seen=new Set();let total=0;
  for(const allocation of payment.allocations){
    const sale=(tables.sales||[]).find(s=>s.id===allocation.saleId);
    if(!sale||sale.customerId!==payment.customerId||seen.has(sale.id)||!validAmount(allocation.amount))return 'Invalid invoice allocation';
    seen.add(sale.id);
    const paid=(tables.duePayments||[]).reduce((n,p)=>n+(p.allocations||[]).filter(a=>a.saleId===sale.id).reduce((v,a)=>v+cents(a.amount),0),0);
    if(cents(allocation.amount)>baseDueCents(sale)-paid)return 'Balance changed for '+(sale.invoice||'an invoice')+'. Review the payment.';
    total+=cents(allocation.amount);
  }
  return total===cents(payment.amount)?'':'Invoice allocations do not match the payment';
}
module.exports={baseDueCents,saleHasPayments,validateDuePayment};
