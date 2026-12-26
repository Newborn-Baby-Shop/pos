// Shared lifecycle rules for pending salesman orders.
function validateSale(tables,sale,previous) {
  if(!sale?.posDraftId)return '';
  const draft=(tables.posDrafts||[]).find(d=>d.id===sale.posDraftId);
  if(!draft)return 'The pending order is no longer available';
  if(draft.status==='completed'&&draft.saleId===sale.id&&previous)return '';
  if(draft.status!=='pending')return 'This pending order has already been completed';
  return '';
}
function completeSale(tables,sale) {
  if(!sale?.posDraftId)return;
  const draft=(tables.posDrafts||[]).find(d=>d.id===sale.posDraftId);
  if(draft)Object.assign(draft,{status:'completed',saleId:sale.id,completedAt:Date.now(),reviewedBy:sale.cashier});
}
function validateDraft(record,existing) {
  if(!record?.id||!record.createdById||!Array.isArray(record.cart)||!record.cart.length)
    return 'Invalid pending order';
  if(!existing) {
    if(record.status!=='pending')return 'Invalid pending order';
    if(record.cart.some(l=>!l.id||!Number.isFinite(Number(l.qty))||Number(l.qty)<=0))return 'Invalid order items';
    return '';
  }
  if(existing.status!=='pending'||record.status!=='cancelled'||record.id!==existing.id||record.createdById!==existing.createdById)
    return 'Only pending orders can be cancelled';
  if(record.cart.length!==existing.cart.length||record.cart.some((l,i)=>l.id!==existing.cart[i].id||Number(l.qty)!==Number(existing.cart[i].qty)))
    return 'Order contents cannot be changed while cancelling';
  return '';
}
module.exports={validateSale,completeSale,validateDraft};
