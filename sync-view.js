// Background synchronization must never replace an active screen.
const syncViewStores={
  dashboard:['sales','products','expenses','stockLosses'],
  pos:['products','batches','customers','posDrafts'],
  products:['products','batches'],cosmetics:['products','batches'],batches:['batches','products'],
  stockLosses:['stockLosses','products','batches'],sales:['sales','duePayments'],
  customers:['customers','sales','duePayments'],suppliers:['suppliers'],
  staff:['staff'],expenses:['expenses'],
  reports:['sales','products','batches','expenses','stockLosses','duePayments'],
  settings:['settings']
};
let syncViewEdited=false;
function syncViewSnapshot() {
  const result={};
  for(const key of new Set(Object.values(syncViewStores).flat())) {
    result[key]=state[key]??null;
  }
  return result;
}
function syncViewValue(value) {
  return JSON.stringify(value,(k,v)=>{
    if(v&&typeof v==='object'&&!Array.isArray(v))
      return Object.fromEntries(Object.keys(v).sort().map(name=>[name,v[name]]));
    return v;
  });
}
function clearSyncViewNotice() {
  syncViewEdited=false;
  const button=document.getElementById('syncViewUpdate');
  if(button){button.hidden=true;button.style.display='none'}
}
function notifySyncViewChanges(before) {
  refreshPosDraftBadge();
  if(!state.user||!before)return;
  const keys=syncViewStores[state.view]||[];
  const after=syncViewSnapshot();
  if(!keys.some(key=>syncViewValue(before[key])!==syncViewValue(after[key])))return;
  let button=document.getElementById('syncViewUpdate');
  if(!button) {
    button=document.createElement('button');
    button.id='syncViewUpdate';button.type='button';button.className='btn ghost small';
    button.textContent='Update view';
    button.title='Show newly synced data when you are ready';
    button.onclick=()=>{
      if(document.getElementById('modalRoot')?.children.length) {
        toast('Finish or close the open form before updating the view');return;
      }
      if((syncViewEdited||(state.view==='pos'&&state.cart?.length))&&
         !confirm('Updating the view may clear unsaved fields. Continue?'))return;
      render();
    };
    document.querySelector('.top-actions')?.appendChild(button);
  }
  button.hidden=false;button.style.display='';
}
for(const event of ['input','change','pointerdown']) {
  document.addEventListener(event,e=>{
    if(e.target instanceof Element&&e.target.closest('#view')&&
       (event!=='pointerdown'||e.target.closest('select')))syncViewEdited=true;
  },true);
}
