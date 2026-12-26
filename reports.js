/* Report generation uses the current local POS snapshot. */
const reportFilters = {type:'daily', day:'', month:'', from:'', to:''};
function reportDay(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);
  const part = k => parts.find(p=>p.type===k)?.value || '';
  return part('year')+'-'+part('month')+'-'+part('day');
}
function reportNumber(n) { return Number.isFinite(Number(n)) ? Number(n) : 0; }
function reportRound(n) { return Math.round((n+Number.EPSILON)*100)/100; }
function reportPeriod() {
  const f=reportFilters;
  if(f.type==='stock') return {from:'',to:'',label:'Current inventory snapshot'};
  if(f.type==='daily') return {from:f.day,to:f.day,label:f.day};
  if(f.type==='monthly') {
    const end=new Date(Date.UTC(Number(f.month.slice(0,4)),Number(f.month.slice(5,7)),0)).getUTCDate();
    return {from:f.month+'-01',to:f.month+'-'+String(end).padStart(2,'0'),label:f.month};
  }
  return {from:f.from,to:f.to,label:f.from+' to '+f.to};
}
function makePosReport(type,period) {
  const n=reportNumber, round=reportRound;
  const within=d=>!!d&&d>=period.from&&d<=period.to;
  const sales=(state.sales||[]).filter(s=>s.syncStatus!=='conflict'&&within(reportDay(s.createdAt))).sort((a,b)=>a.createdAt-b.createdAt);
  const expenses=canReadDataStore('expenses') ? (state.expenses||[]).filter(e=>within(e.date)) : [];
  const losses=(state.stockLosses||[]).filter(e=>within(e.date||reportDay(e.createdAt)));
  const saleCost=s=>(s.items||[]).reduce((t,i)=>t+Math.max(0,n(i.qty)-n(i.returnedQty))*n(i.cost),0);
  const totalSales=sales.reduce((t,s)=>t+n(s.total),0), totalCost=sales.reduce((t,s)=>t+saleCost(s),0);
  const expenseTotal=expenses.reduce((t,e)=>t+n(e.amount),0), lossTotal=losses.reduce((t,e)=>t+n(e.qty)*n(e.cost),0);
  let title,columns,rows,summary;
  if(type==='stock') {
    title='Stock report';
    columns=['Product','SKU','Category','On hand','Unit','Minimum stock','Unit cost (BDT)','Stock value (BDT)','Expired quantity','Status'];
    const today=reportDay(new Date());
    rows=(state.products||[]).map(p=>{
      const expired=(state.batches||[]).filter(b=>b.productId===p.id&&batchExpiry(b,p)&&batchExpiry(b,p)<today).reduce((t,b)=>t+Math.max(0,n(b.qty)),0);
      return {'Product':p.name,'SKU':p.sku||'','Category':p.category||'','On hand':n(p.stock),'Unit':p.unit||'','Minimum stock':n(p.minStock),'Unit cost (BDT)':n(p.cost),'Stock value (BDT)':round(n(p.stock)*n(p.cost)),'Expired quantity':expired,'Status':n(p.stock)<=n(p.minStock)?'Low stock':'Available'};
    });
    summary=[['Products',rows.length],['Stock value (BDT)',round(rows.reduce((t,r)=>t+r['Stock value (BDT)'],0))],['Low stock products',rows.filter(r=>r.Status==='Low stock').length],['Expired units',rows.reduce((t,r)=>t+r['Expired quantity'],0)]];
  } else if(type==='expenses') {
    title='Expense report';
    columns=['Date','Category','Description','Paid to','Payment method','Amount (BDT)','Notes'];
    rows=expenses.sort((a,b)=>a.date.localeCompare(b.date)).map(e=>({'Date':e.date,'Category':e.category||'Other','Description':e.description||'','Paid to':e.paidTo||'','Payment method':e.paymentMethod||'','Amount (BDT)':n(e.amount),'Notes':e.notes||''}));
    summary=[['Expenses',rows.length],['Total expenses (BDT)',round(expenseTotal)]];
  } else if(type==='monthly'||type==='analysis') {
    title=type==='monthly'?'Monthly sales report':'Sales analysis report';
    const byDay=new Map();
    const get=d=>{if(!byDay.has(d))byDay.set(d,{count:0,sales:0,cost:0,expenses:0,loss:0});return byDay.get(d)};
    sales.forEach(s=>{const r=get(reportDay(s.createdAt));r.count++;r.sales+=n(s.total);r.cost+=saleCost(s)});
    if(type==='analysis') {
      expenses.forEach(e=>get(e.date).expenses+=n(e.amount));
      losses.forEach(e=>get(e.date||reportDay(e.createdAt)).loss+=n(e.qty)*n(e.cost));
    }
    columns=['Date','Transactions','Net sales (BDT)','Item cost (BDT)','Gross profit (BDT)'];
    const showExpenses=type==='analysis'&&canReadDataStore('expenses');
    if(showExpenses) columns.push('Expenses (BDT)','Stock losses (BDT)','Estimated net (BDT)');
    rows=[...byDay.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([d,r])=>{
      const row={'Date':d,'Transactions':r.count,'Net sales (BDT)':round(r.sales),'Item cost (BDT)':round(r.cost),'Gross profit (BDT)':round(r.sales-r.cost)};
      if(showExpenses) Object.assign(row,{'Expenses (BDT)':round(r.expenses),'Stock losses (BDT)':round(r.loss),'Estimated net (BDT)':round(r.sales-r.cost-r.expenses-r.loss)});
      return row;
    });
    summary=[['Transactions',sales.length],['Net sales (BDT)',round(totalSales)],['Item cost (BDT)',round(totalCost)],['Gross profit (BDT)',round(totalSales-totalCost)]];
    if(showExpenses) summary.push(['Expenses (BDT)',round(expenseTotal)],['Stock losses (BDT)',round(lossTotal)],['Estimated net (BDT)',round(totalSales-totalCost-expenseTotal-lossTotal)]);
  } else {
    title=type==='daily'?'Daily sales report':'Custom sales report';
    columns=['Date','Invoice','Customer','Cashier','Payment method','Net sales (BDT)','Item cost (BDT)','Gross profit (BDT)','Outstanding (BDT)'];
    rows=sales.map(s=>({'Date':reportDay(s.createdAt),'Invoice':s.invoice||'','Customer':s.customerName||'Walk-in','Cashier':s.cashier||'','Payment method':s.paymentMethod||'','Net sales (BDT)':n(s.total),'Item cost (BDT)':round(saleCost(s)),'Gross profit (BDT)':round(n(s.total)-saleCost(s)),'Outstanding (BDT)':remainingDueCents(s)/100}));
    summary=[['Transactions',sales.length],['Net sales (BDT)',round(totalSales)],['Item cost (BDT)',round(totalCost)],['Gross profit (BDT)',round(totalSales-totalCost)]];
  }
  return {title,columns,rows,summary,period:period.label};
}
function reportDownload(blob,name) {
  const url=URL.createObjectURL(blob), a=document.createElement('a');
  a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function reportCsv(report) {
  const cell=value=>{
    let s=String(value??'');
    if(typeof value!=='number'&&/^[\s]*[=+@-]/.test(s)) s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  };
  return new Blob(['\ufeff',[report.columns.map(cell).join(','),...report.rows.map(r=>report.columns.map(c=>cell(r[c])).join(','))].join('\r\n')],{type:'text/csv;charset=utf-8'});
}
function reportXls(report,name) {
  if(typeof XLSX==='undefined') throw Error('Excel export is unavailable. Reload the page and try again.');
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([[report.title],['Period',report.period],[],['Summary','Value'],...report.summary]),'Summary');
  const chunk=65000;
  for(let i=0;i<Math.max(1,report.rows.length);i+=chunk) {
    const data=[report.columns,...report.rows.slice(i,i+chunk).map(r=>report.columns.map(c=>r[c]??''))];
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(data),i?'Data '+(i/chunk+1):'Data');
  }
  XLSX.writeFile(wb,name,{bookType:'biff8'});
}
function reportPdfBlob(images) {
  const enc=new TextEncoder(), parts=[], offsets=[0];
  let size=0;
  const add=x=>{const b=typeof x==='string'?enc.encode(x):x;parts.push(b);size+=b.length};
  const obj=(id,body)=>{offsets[id]=size;add(id+' 0 obj\n');add(body);add('\nendobj\n')};
  add('%PDF-1.4\n');
  obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
  obj(2,'<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
  images.forEach((bytes,i)=>{
    const id=3+i*3;
    obj(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 841.89 595.28] /Resources << /XObject << /Im0 '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>');
    offsets[id+1]=size;add((id+1)+' 0 obj\n<< /Type /XObject /Subtype /Image /Width 1754 /Height 1240 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream\n');add(bytes);add('\nendstream\nendobj\n');
    const stream='q 841.89 0 0 595.28 0 0 cm /Im0 Do Q';
    obj(id+2,'<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
  });
  const xref=size;
  add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
  for(let i=1;i<offsets.length;i++) add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
  add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF');
  return new Blob(parts,{type:'application/pdf'});
}
async function reportPdf(report) {
  const canvas=document.createElement('canvas');canvas.width=1754;canvas.height=1240;
  const ctx=canvas.getContext('2d'), images=[];
  if(!ctx) throw Error('PDF rendering is unavailable');
  const font='"Nirmala UI","Noto Sans Bengali",Arial,sans-serif';
  let y=0, page=0;
  const start=()=>{
    page++;ctx.fillStyle='#fff';ctx.fillRect(0,0,1754,1240);
    ctx.fillStyle='#17243a';ctx.font='bold 36px '+font;ctx.fillText(report.title,60,65);
    ctx.font='22px '+font;ctx.fillStyle='#52627a';ctx.fillText(report.period,60,102);
    ctx.fillStyle='#d5dce6';ctx.fillRect(60,120,1634,2);y=154;
  };
  const finish=async()=>{
    ctx.font='18px '+font;ctx.fillStyle='#52627a';ctx.fillText('Page '+page,60,1205);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.92));
    if(!blob) throw Error('Could not create PDF page');
    images.push(new Uint8Array(await blob.arrayBuffer()));
  };
  const wrap=(str,max)=>{
    const lines=[];let line='';
    for(const word of String(str).split(/\s+/)) {
      if(line&&ctx.measureText(line+' '+word).width>max){lines.push(line);line=''}
      if(ctx.measureText(word).width>max) {
        for(const ch of word){if(ctx.measureText(line+ch).width>max){lines.push(line);line=''}line+=ch}
      } else line+=(line?' ':'')+word;
    }
    if(line)lines.push(line);return lines.length?lines:[''];
  };
  start();
  ctx.font='bold 24px '+font;ctx.fillStyle='#17243a';ctx.fillText('Summary',60,y);y+=34;
  ctx.font='21px '+font;
  for(const [label,value] of report.summary){ctx.fillText(label+': '+value,60,y);y+=29}
  y+=18;
  for(const row of report.rows) {
    ctx.font='20px '+font;
    const lines=wrap(report.columns.map(c=>c+': '+String(row[c]??'')).join('   |   '),1634);
    if(y+Math.min(lines.length,35)*27+18>1150){await finish();start()}
    for(const line of lines) {
      if(y+27>1150){await finish();start()}
      ctx.font='20px '+font;ctx.fillStyle='#17243a';ctx.fillText(line,60,y);y+=27;
    }
    ctx.fillStyle='#d5dce6';ctx.fillRect(60,y,1634,1);y+=16;
  }
  if(!report.rows.length){ctx.font='22px '+font;ctx.fillText('No records for this period.',60,y)}
  await finish();return reportPdfBlob(images);
}
function generatedReportsPage(v) {
  setTitle('Reports');
  const today=reportDay(new Date()), f=reportFilters;
  if(!f.day)f.day=today;
  if(!f.month)f.month=today.slice(0,7);
  if(!f.from)f.from=today.slice(0,7)+'-01';
  if(!f.to)f.to=today;
  const types=[['daily','Daily sales'],['monthly','Monthly sales'],['custom','Custom date sales'],['stock','Stock']];
  if(canReadDataStore('expenses'))types.push(['expenses','Expenses']);
  types.push(['analysis','Analysis']);
  if(!types.some(t=>t[0]===f.type))f.type='daily';
  const dateField=(label,key,type)=>'<label class="form-group"><span>'+label+'</span><input class="field" type="'+type+'" data-report-filter="'+key+'" value="'+esc(f[key])+'" required></label>';
  let dates='';
  if(f.type==='daily')dates=dateField('Date','day','date');
  else if(f.type==='monthly')dates=dateField('Month','month','month');
  else if(f.type!=='stock')dates=dateField('From','from','date')+dateField('To','to','date');
  v.innerHTML='<div class="card" style="margin-bottom:16px"><h2 style="font-size:16px">Report generator</h2><p class="muted">Choose a report and date range, then download the full results.</p><div class="toolbar" style="align-items:end"><label class="form-group"><span>Report type</span><select class="field" id="reportType">'+types.map(([key,label])=>'<option value="'+key+'" '+(key===f.type?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'+dates+'</div><div class="quick-actions"><button class="btn" data-report-format="pdf">Download PDF</button><button class="btn secondary" data-report-format="xls">Download XLS</button><button class="btn ghost" data-report-format="csv">Download CSV</button></div></div><div id="reportPreview"></div>';
  document.getElementById('reportType').onchange=e=>{f.type=e.target.value;generatedReportsPage(v)};
  const preview=document.getElementById('reportPreview');
  let current=null;
  const update=()=>{
    const period=reportPeriod(), valid=f.type==='stock'||(/^\d{4}-\d{2}-\d{2}$/.test(period.from)&&/^\d{4}-\d{2}-\d{2}$/.test(period.to)&&period.from<=period.to);
    v.querySelectorAll('[data-report-format]').forEach(b=>b.disabled=!valid);
    if(!valid){current=null;preview.innerHTML='<div class="card">Choose a valid date range.</div>';return}
    current=makePosReport(f.type,period);
    const r=current, sample=r.rows.slice(0,200);
    preview.innerHTML='<div class="grid stats">'+r.summary.slice(0,4).map(([k,val])=>stat(esc(k.toUpperCase()),esc(typeof val==='number'?val.toLocaleString():val),'Selected report')).join('')+'</div><div class="card table-wrap"><h2 style="font-size:16px">'+esc(r.title)+'</h2><p class="muted">'+esc(r.period)+' · '+r.rows.length+' records'+(r.rows.length>200?' · Showing first 200; downloads include all records.':'')+'</p><table class="data-table"><thead><tr>'+r.columns.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+(sample.map(row=>'<tr>'+r.columns.map(c=>'<td>'+esc(row[c]??'')+'</td>').join('')+'</tr>').join('')||'<tr><td class="empty" colspan="'+r.columns.length+'">No records for this period.</td></tr>')+'</tbody></table></div>';
  };
  v.querySelectorAll('[data-report-filter]').forEach(input=>input.onchange=()=>{f[input.dataset.reportFilter]=input.value;update()});
  v.querySelectorAll('[data-report-format]').forEach(button=>button.onclick=async()=>{
    if(!current)return;
    const r=current, format=button.dataset.reportFormat, name='newborn-'+f.type+'-'+r.period.replace(/[^0-9A-Za-z-]+/g,'-')+'.'+format;
    button.disabled=true;
    try {
      if(format==='csv')reportDownload(reportCsv(r),name);
      else if(format==='xls')reportXls(r,name);
      else reportDownload(await reportPdf(r),name);
      toast('Report downloaded');
    } catch(error){toast(error.message||'Could not download report')}
    finally{button.disabled=false}
  });
  update();
}
