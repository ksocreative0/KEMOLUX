(function(){
  'use strict';
  const client=window.kemoluxSupabase;
  if(!client)return;
  const $=id=>document.getElementById(id);
  const money=n=>'₦'+Number(n||0).toLocaleString('en-NG',{maximumFractionDigits:2});
  const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date=d=>d?new Date(d).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'}):'—';
  let started=false, items=[], orders=[], customers=[], payments=[], schedules=[];
  async function start(){if(started)return;started=true;await load();}
  document.addEventListener('kemolux:admin-ready',start);
  if($('adminApp')&&!$('adminApp').hidden)start();

  async function load(){
    try{
      const [o,i,c,p,s]=await Promise.all([
        client.from('kemolux_orders').select('*').order('created_at',{ascending:false}),
        client.from('kemolux_order_items').select('*').order('id',{ascending:false}),
        client.from('kemolux_customers').select('*').order('full_name'),
        client.from('kemolux_payments').select('*').order('submitted_at',{ascending:false}),
        client.from('kemolux_installment_schedule').select('*').order('due_at')
      ]);
      for(const r of [o,i,c,p,s])if(r.error)throw r.error;
      orders=o.data||[];items=i.data||[];customers=c.data||[];payments=p.data||[];schedules=s.data||[];
      renderAll();
    }catch(e){
      ['cloudAllOrders','cloudAdminOrders','cloudAdminCustomers','cloudCompletedOrders','cloudDeliveredOrders'].forEach(id=>{const root=$(id);if(root)root.innerHTML=`<p class="subline">Could not load cloud records: ${safe(e.message)}</p>`;});
      console.error('Admin cloud data load failed',e);
    }
  }
  const orderFor=id=>orders.find(o=>o.id===id);
  const itemPayments=id=>payments.filter(p=>p.order_item_id===id);
  const paid=id=>itemPayments(id).filter(p=>p.verification_status==='Confirmed').reduce((n,p)=>n+Number(p.amount),0);
  const pending=id=>itemPayments(id).filter(p=>p.verification_status==='Awaiting verification').reduce((n,p)=>n+Number(p.amount),0);
  const balance=i=>Math.max(0,Number(i.line_total||Number(i.unit_price)*Number(i.quantity))-paid(i.id));
  const varieties=i=>{const v=i.selected_varieties||[];return Array.isArray(v)?v.map(x=>typeof x==='string'?x:[x.name,x.value].filter(Boolean).join(': ')).join(', ')||'—':safe(v);};
  function paymentReceipts(i){return itemPayments(i.id).map(p=>`<div class="receipt-entry"><b>${money(p.amount)}</b> · ${safe(p.verification_status)} · ${safe(p.receipt_file_name||'Receipt')} · ${date(p.submitted_at)} ${p.receipt_path?`<button type="button" data-receipt="${safe(p.id)}">VIEW RECEIPT</button>`:''} ${p.verification_status==='Awaiting verification'?`<button type="button" data-confirm-payment="${safe(p.id)}">CONFIRM PAID</button>`:''}</div>`).join('')||'<small>No receipt submitted.</small>';}
  function productRow(i){
    const o=orderFor(i.order_id);
    const img=i.product_image_url?`<img src="${safe(i.product_image_url)}" alt="" style="width:48px;height:58px;object-fit:cover;border-radius:7px;vertical-align:middle;margin-right:8px">`:'';
    const dueList=schedules.filter(x=>x.order_item_id===i.id).map(x=>`${date(x.due_at)} · ${money(x.amount)} · ${safe(x.status)}`).join('<br>')||'—';
    return `<tr><td>${safe(o?.customer_email||'')}</td><td>${img}<b>${safe(i.product_title)}</b><br><small>Qty ${i.quantity}</small></td><td>${safe(varieties(i))}</td><td>${date(o?.created_at)}</td><td>${money(i.line_total||Number(i.unit_price)*Number(i.quantity))}</td><td>${money(paid(i.id))}</td><td><b>${money(balance(i))}</b></td><td><small>${dueList}</small></td><td>${date(o?.completed_at||o?.delivered_at)}</td><td><details><summary>${itemPayments(i.id).length} receipt(s)</summary>${paymentReceipts(i)}</details></td><td><select data-fulfilment="${safe(i.order_id)}"><option value="Pending" ${o?.order_status==='Pending'?'selected':''}>Pending</option><option value="Awaiting verification" ${o?.order_status==='Awaiting verification'?'selected':''}>Awaiting payment verification</option><option value="Part-paid" ${o?.order_status==='Part-paid'?'selected':''}>Part-paid</option><option value="Payment confirmed" ${o?.order_status==='Payment confirmed'?'selected':''}>Payment confirmed</option><option value="Completed" ${o?.order_status==='Completed'?'selected':''}>Completed</option><option value="Delivered" ${o?.order_status==='Delivered'?'selected':''}>Delivered</option></select></td><td><button type="button" class="button outline" data-delete-order="${safe(i.order_id)}">DELETE ORDER</button></td></tr>`;
  }
  function tableFor(rows){
    return `<div class="admin-order-grid">${rows.map(i=>{
      const o=orderFor(i.order_id)||{};
      const total=Number(i.line_total||Number(i.unit_price)*Number(i.quantity));
      const dueList=schedules.filter(x=>x.order_item_id===i.id).map(x=>`${date(x.due_at)} · ${money(x.amount)} · ${safe(x.status)}`).join('<br>')||'—';
      return `<article class="admin-order-card">
        <div class="admin-order-card-head">${i.product_image_url?`<img src="${safe(i.product_image_url)}" alt="">`:''}
          <div><b>${safe(i.product_title)}</b><small>Qty ${i.quantity} · ${safe(varieties(i))}</small><small>Order ${date(o.created_at)} · ${safe(o.id||'')}</small></div>
          <span class="admin-order-status">${safe(o.order_status||'Pending')}</span>
        </div>
        <div class="admin-order-card-customer"><b>${safe(o.customer_name||'Customer')}</b><span>${safe(o.customer_email||'')}</span><span>${safe(o.customer_phone||'')}</span><span>${safe(o.delivery_address||'')}</span></div>
        <div class="admin-order-card-metrics"><div><small>Order total</small><b>${money(total)}</b></div><div><small>Paid</small><b>${money(paid(i.id))}</b></div><div><small>Outstanding</small><b>${money(balance(i))}</b></div></div>
        <div class="admin-order-card-details"><div><small>Installment schedule</small><p>${dueList}</p></div><div><small>Completed / delivered</small><p>${date(o.completed_at||o.delivered_at)}</p></div></div>
        <details class="admin-order-receipts"><summary>${itemPayments(i.id).length} receipt(s) · Review payment</summary>${paymentReceipts(i)}</details>
        <div class="admin-order-actions"><label>Order status <select data-fulfilment="${safe(i.order_id)}"><option value="Pending" ${o.order_status==='Pending'?'selected':''}>Pending</option><option value="Awaiting verification" ${o.order_status==='Awaiting verification'?'selected':''}>Awaiting payment verification</option><option value="Part-paid" ${o.order_status==='Part-paid'?'selected':''}>Part-paid</option><option value="Payment confirmed" ${o.order_status==='Payment confirmed'?'selected':''}>Payment confirmed</option><option value="Completed" ${o.order_status==='Completed'?'selected':''}>Completed</option><option value="Delivered" ${o.order_status==='Delivered'?'selected':''}>Delivered</option><option value="Cancelled" ${o.order_status==='Cancelled'?'selected':''}>Cancelled</option></select></label><button type="button" class="button outline" data-delete-order="${safe(i.order_id)}">DELETE ORDER</button></div>
      </article>`;
    }).join('')||'<p class="subline">No records in this section.</p>'}</div>`;
  }

  function putHTML(id, html){
    const root=$(id);
    if(root) root.innerHTML=html;
    else console.warn('Admin dashboard container is missing:', id);
  }
  function renderAll(){
    const openItems=items.filter(i=>!['Completed','Delivered'].includes(orderFor(i.order_id)?.order_status));
    // Full history is visible to the administrator; other panels are filtered views.
    putHTML('cloudAllOrders', tableFor(items));
    putHTML('cloudAdminOrders', tableFor(openItems));
    putHTML('cloudCompletedOrders', tableFor(items.filter(i=>orderFor(i.order_id)?.order_status==='Completed')));
    putHTML('cloudDeliveredOrders', tableFor(items.filter(i=>orderFor(i.order_id)?.order_status==='Delivered')));
    const totals=new Map();
    items.forEach(i=>{const o=orderFor(i.order_id);if(!o)return;const id=o.customer_id;const t=totals.get(id)||{paid:0,due:0};t.paid+=paid(i.id);t.due+=balance(i);totals.set(id,t);});
    putHTML('cloudAdminCustomers', `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Customer name</th><th>Email</th><th>Delivery address</th><th>Phone</th><th>Total paid</th><th>Total dues</th><th>Manage</th></tr></thead><tbody>${customers.map(c=>{const t=totals.get(c.id)||{paid:0,due:0};return `<tr><td>${safe(c.full_name)}</td><td>${safe(c.email)}</td><td>${safe(c.delivery_address)}</td><td>${safe(c.phone)}</td><td>${money(t.paid)}</td><td>${money(t.due)}</td><td><button type="button" class="button outline" data-delete-customer="${safe(c.id)}">DELETE CUSTOMER</button></td></tr>`;}).join('')||'<tr><td colspan="7">No customer accounts yet.</td></tr>'}</tbody></table></div>`);
  }
  document.addEventListener('click',async e=>{
    const deleteOrder=e.target.closest('[data-delete-order]');
    const deleteCustomer=e.target.closest('[data-delete-customer]');
    if(deleteOrder || deleteCustomer){
      const customerMode=!!deleteCustomer;
      const id=customerMode?deleteCustomer.dataset.deleteCustomer:deleteOrder.dataset.deleteOrder;
      const promptText=customerMode
        ? 'Delete this customer profile and ALL of their orders, receipts and installment records? This cannot be undone.'
        : 'Delete this order and its payment receipts and installment records? This cannot be undone.';
      if(!window.confirm(promptText)) return;
      const button=customerMode?deleteCustomer:deleteOrder; button.disabled=true;
      try{
        let orderIds=[];
        if(customerMode){
          orderIds=orders.filter(o=>o.customer_id===id).map(o=>o.id);
        }else orderIds=[id];
        for(const orderId of orderIds){
          const paths=payments.filter(p=>p.order_id===orderId).map(p=>p.receipt_path).filter(Boolean);
          const {error:pe}=await client.from('kemolux_payments').delete().eq('order_id',orderId);if(pe)throw pe;
          const {error:se}=await client.from('kemolux_installment_schedule').delete().eq('order_id',orderId);if(se)throw se;
          const {error:ie}=await client.from('kemolux_order_items').delete().eq('order_id',orderId);if(ie)throw ie;
          const {error:oe}=await client.from('kemolux_orders').delete().eq('id',orderId);if(oe)throw oe;
          if(paths.length) await client.storage.from('payment-receipts').remove([...new Set(paths)]);
        }
        if(customerMode){
          const {error:ce}=await client.from('kemolux_customers').delete().eq('id',id);if(ce)throw ce;
        }
        await load();
      }catch(err){alert('Could not delete record: '+err.message);button.disabled=false;}
      return;
    }
    const confirm=e.target.closest('[data-confirm-payment]');
    if(confirm){const id=confirm.dataset.confirmPayment;confirm.disabled=true;try{const payment=payments.find(p=>p.id===id);if(!payment)throw new Error('Payment record not found.');const {error}=await client.from('kemolux_payments').update({verification_status:'Confirmed',verified_at:new Date().toISOString()}).eq('id',id);if(error)throw error;
      payment.verification_status='Confirmed';payment.verified_at=new Date().toISOString();await syncItemSchedule(payment.order_item_id);
      await syncOrderTotals(payment.order_id);await load();
    }catch(err){alert('Could not confirm payment: '+err.message);confirm.disabled=false;}}
    const receipt=e.target.closest('[data-receipt]');if(receipt){const p=payments.find(x=>x.id===receipt.dataset.receipt);if(!p?.receipt_path)return;const viewer=window.open('about:blank','_blank');if(!viewer){alert('Please allow pop-ups to view payment receipts.');return;}viewer.document.write('<title>Loading payment receipt…</title><p style="font:16px sans-serif;padding:24px">Loading secure receipt…</p>');try{const {data,error}=await client.storage.from('payment-receipts').createSignedUrl(p.receipt_path,300);if(error)throw error;viewer.location.href=data.signedUrl;}catch(err){viewer.close();alert('Could not open receipt: '+err.message);}}
  });
  document.addEventListener('change',async e=>{
    const select=e.target.closest('[data-fulfilment]');if(!select)return;
    const id=select.dataset.fulfilment,value=select.value;
    const patch={order_status:value};if(value==='Completed')patch.completed_at=new Date().toISOString();if(value==='Delivered')patch.delivered_at=new Date().toISOString();
    select.disabled=true;try{const {error}=await client.from('kemolux_orders').update(patch).eq('id',id);if(error)throw error;await load();}catch(err){alert('Could not update order status: '+err.message);select.disabled=false;}
  });
  async function syncItemSchedule(itemId){
    const confirmedInstallments=payments.filter(p=>p.order_item_id===itemId&&p.payment_kind!=='initial'&&p.verification_status==='Confirmed').reduce((n,p)=>n+Number(p.amount),0);
    const rows=schedules.filter(s=>s.order_item_id===itemId).sort((a,b)=>a.sequence_number-b.sequence_number);
    let covered=0;
    for(const row of rows){covered+=Number(row.amount);const status=confirmedInstallments+0.001>=covered?'Paid':'Due';if(row.status!==status){const {error}=await client.from('kemolux_installment_schedule').update({status}).eq('id',row.id);if(error)throw error;}}
  }
  async function syncOrderTotals(orderId){
    const orderItems=items.filter(i=>i.order_id===orderId);let totalPaid=0,pendingAmount=0;
    orderItems.forEach(i=>itemPayments(i.id).forEach(p=>{if(p.verification_status==='Confirmed')totalPaid+=Number(p.amount);else if(p.verification_status==='Awaiting verification')pendingAmount+=Number(p.amount);}));
    const order=orderFor(orderId);const patch={verified_paid:Number(totalPaid.toFixed(2)),pending_verification:Number(pendingAmount.toFixed(2))};
    if(!['Completed','Delivered'].includes(order?.order_status)){if(totalPaid>=Number(order?.order_total||0))patch.order_status='Payment confirmed';else if(totalPaid>0)patch.order_status='Part-paid';}
    const {error}=await client.from('kemolux_orders').update(patch).eq('id',orderId);if(error)throw error;
  }
})();
