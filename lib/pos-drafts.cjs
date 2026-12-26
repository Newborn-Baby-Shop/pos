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
  if(existing)return 'A submitted order cannot be overwritten';
  if(!record?.id||record.status!=='pending'||!record.createdById||!Array.isArray(record.cart)||!record.cart.length)
    return 'Invalid pending order';
  if(record.cart.some(l=>!l.id||!Number.isFinite(Number(l.qty))||Number(l.qty)<=0))return 'Invalid order items';
  return '';
}
module.exports={validateSale,completeSale,validateDraft};
