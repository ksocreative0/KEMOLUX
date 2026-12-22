(function(){
  'use strict';
  const client=window.kemoluxSupabase;
  if(!client)return;
  const $=id=>document.getElementById(id);
  const money=n=>'₦'+Number(n||0).toLocaleString('en-NG',{maximumFractionDigits:2});
  const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date=d=>d?new Date(d).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'}):'—';
  let started=false, items=[], orders=[], customers=[], payments=[], schedules=[];
  async function start(){
    if(started)return;started=true;await load();
    try {
      client.channel('kemolux-admin-order-notifications')
        .on('postgres_changes',{event:'INSERT',schema:'public',table:'kemolux_orders'},payload=>{
          const order=payload.new||{};
          const label=order.payment_type==='installment'
            ? `New INSTALLMENT order received. Selected period: ${order.installment_period||'not recorded'}. Initial payment to confirm: ${money(order.initial_payment||0)}.`
            : `New FULL PAYMENT order received. Total to confirm: ${money(order.order_total||0)}.`;
          alert(label+' Open All customer orders and check your bank account.');
          load();
        }).subscribe();
    } catch(err) { console.warn('Live order notifications could not be enabled:',err); }
  }
  document.addEventListener('kemolux:admin-ready',start);
  if($('adminApp')&&!$('adminApp').hidden)start();

  async function load(){
    try{
      const [o,i,c,p]=await Promise.all([
        client.from('kemolux_orders').select('*').order('created_at',{ascending:false}),
        client.from('kemolux_order_items').select('*').order('id',{ascending:false}),
        client.from('kemolux_customers').select('*').order('full_name'),
        client.from('kemolux_payments').select('*').order('submitted_at',{ascending:false})
      ]);
      for(const r of [o,i,c,p])if(r.error)throw r.error;
      orders=o.data||[];items=i.data||[];customers=c.data||[];payments=p.data||[];schedules=[];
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
  const confirmedForSchedule=id=>{
    const schedule=schedules.find(s=>s.id===id);if(!schedule)return 0;
    const linked=payments.filter(p=>p.schedule_id===id&&p.verification_status==='Confirmed').reduce((n,p)=>n+Number(p.amount),0);
    const ordered=schedules.filter(s=>s.order_item_id===schedule.order_item_id).sort((a,b)=>Number(a.sequence_number||0)-Number(b.sequence_number||0));
    const index=ordered.findIndex(s=>s.id===id);
    const prior=ordered.slice(0,index).reduce((n,s)=>n+Number(s.amount||0),0);
    const legacy=payments.filter(p=>p.order_item_id===schedule.order_item_id&&!p.schedule_id&&p.payment_kind!=='initial'&&p.verification_status==='Confirmed').reduce((n,p)=>n+Number(p.amount),0);
    return linked+Math.max(0,Math.min(Number(schedule.amount||0),legacy-prior));
  };
  const balance=i=>Math.max(0,Number(i.line_total||Number(i.unit_price)*Number(i.quantity))-paid(i.id));
  const varieties=i=>{const v=i.selected_varieties||[];return Array.isArray(v)?v.map(x=>typeof x==='string'?x:[x.name,x.value].filter(Boolean).join(': ')).join(', ')||'—':safe(v);};
  function paymentReceipts(i){
    const rows=itemPayments(i.id).filter(p=>p.verification_status==='Confirmed');
    return rows.map(p=>`<div class="receipt-entry"><b>${money(p.amount)}</b> · Manually confirmed · ${date(p.paid_on||p.verified_at||p.submitted_at)}</div>`).join('')||'<small>No payment has been confirmed by admin yet.</small>';
  }

  function productRow(i){
    const o=orderFor(i.order_id);
    const img=i.product_image_url?`<img src="${safe(i.product_image_url)}" alt="" style="width:48px;height:58px;object-fit:cover;border-radius:7px;vertical-align:middle;margin-right:8px">`:'';
    const itemSubmitted=paid(i.id);
    const dueList=o?.payment_type==='installment' ? `Installment · ${safe(o.installment_period||'Period not recorded')}<br>Initial payment expected: ${money(o?.initial_payment||0)}<br>Remaining balance: ${money(Math.max(0,Number(i.line_total||Number(i.unit_price)*Number(i.quantity))-itemSubmitted))} · Follow up manually` : 'Full payment';
    return `<tr><td>${safe(o?.customer_email||'')}</td><td>${img}<b>${safe(i.product_title)}</b><br><small>Qty ${i.quantity}</small></td><td>${safe(varieties(i))}</td><td>${date(o?.created_at)}</td><td>${money(i.line_total||Number(i.unit_price)*Number(i.quantity))}</td><td>${money(paid(i.id))}</td><td><b>${money(balance(i))}</b></td><td><small>${dueList}</small></td><td>${date(o?.completed_at||o?.delivered_at)}</td><td><details><summary>Payment confirmation history</summary>${paymentReceipts(i)}</details></td><td><select data-fulfilment="${safe(i.order_id)}"><option value="Pending" ${o?.order_status==='Pending'?'selected':''}>Pending</option><option value="Awaiting confirmation" ${o?.order_status==='Awaiting confirmation'?'selected':''}>Awaiting confirmation</option><option value="Part-paid" ${o?.order_status==='Part-paid'?'selected':''}>Part-paid</option><option value="Payment confirmed" ${o?.order_status==='Payment confirmed'?'selected':''}>Payment confirmed</option><option value="Completed" ${o?.order_status==='Completed'?'selected':''}>Completed</option><option value="Delivered" ${o?.order_status==='Delivered'?'selected':''}>Delivered</option></select></td><td><button type="button" class="button outline" data-delete-order="${safe(i.order_id)}">DELETE ORDER</button></td></tr>`;
  }
  function tableFor(rows){
    const grouped=new Map();rows.forEach(i=>{const list=grouped.get(i.order_id)||[];list.push(i);grouped.set(i.order_id,list);});
    return `<div class="admin-order-grid">${[...grouped.entries()].map(([orderId,orderRows])=>{
      const o=orderFor(orderId)||{};
      const total=Number(o.order_total||orderRows.reduce((n,i)=>n+Number(i.line_total||Number(i.unit_price)*Number(i.quantity)),0));
      const orderPaid=Number(o.verified_paid||0);
      const outstanding=Math.max(0,total-orderPaid);
      const term=String(o.installment_period||'').replace(/:/g,' ');
      const products=orderRows.map(i=>`<div class="admin-product-line">${i.product_image_url?`<img src="${safe(i.product_image_url)}" alt="${safe(i.product_title)}">`:''}<div><b>${safe(i.product_title)}</b><small>Quantity: ${safe(i.quantity)}</small><small>Style / variations: ${safe(varieties(i))}</small></div></div>`).join('');
      const history=payments.filter(p=>p.order_id===orderId&&p.verification_status==='Confirmed').map(p=>`<div class="receipt-entry"><b>${money(p.amount)}</b> · Confirmed · ${date(p.paid_on||p.verified_at||p.submitted_at)}</div>`).join('')||'<small>No bank payments recorded yet.</small>';
      const statusOptions=['Awaiting confirmation','Part-paid','Payment confirmed','Processing','Delivered','Completed','Cancelled'];
      return `<article class="admin-order-card">
        <div class="admin-order-products">${products}</div>
        <div class="admin-order-card-details admin-order-product-meta"><div><small>Order date</small><p>${date(o.created_at)}</p></div><div><small>Order number</small><p>${safe(o.id||'—')}</p></div><div><small>Customer</small><p>${safe(o.customer_name||'Customer')}</p></div></div>
        <section class="admin-order-info"><h4>Delivery details</h4><p>${safe(o.customer_email||'')}</p><p>${safe(o.customer_phone||'')}</p><p>${safe(o.delivery_address||'Delivery details not provided')}</p></section>
        <section class="admin-order-info"><h4>Payment summary</h4><div class="admin-order-card-metrics"><div><small>Payment type</small><b>${o.payment_type==='installment'?'Installment':'Full payment'}</b></div><div><small>Order total</small><b>${money(total)}</b></div><div><small>Total weeks</small><b>${safe(term||'—')}</b></div><div><small>Expected initial payment</small><b>${money(o.initial_payment||total)}</b></div><div><small>Amount paid</small><b>${money(orderPaid)}</b></div><div><small>Outstanding</small><b>${money(outstanding)}</b></div><div><small>Payment status</small><b>${safe(o.payment_status||(orderPaid<=0?'unpaid':orderPaid>=total?'paid':'partially_paid'))}</b></div></div></section>
        <section class="admin-order-info"><h4>Confirmed bank payments</h4>${history}
          <form class="admin-record-payment" data-record-payment="${safe(o.id)}"><label>Total amount paid so far (₦)<input name="amount_paid" type="number" min="0" step="0.01" max="${total}" value="${orderPaid.toFixed(2)}" required placeholder="Enter total paid"></label><label>Date received<input name="paid_on" type="date" value="${new Date().toISOString().slice(0,10)}" required></label><button type="submit" class="button dark" ${outstanding<=0?'disabled':''}>UPDATE PAYMENT</button></form>
        </section>
        <div class="admin-order-actions"><label>Order status<select data-fulfilment="${safe(o.id)}">${statusOptions.map(v=>`<option value="${v}" ${o.order_status===v?'selected':''}>${v}</option>`).join('')}</select></label><button type="button" class="button outline" data-complete-order="${safe(o.id)}">COMPLETE ORDER</button><button type="button" class="button outline" data-delete-order="${safe(o.id)}">DELETE ORDER</button></div>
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
    const completeOrder=e.target.closest('[data-complete-order]');
    if(completeOrder){const id=completeOrder.dataset.completeOrder;completeOrder.disabled=true;try{const {error}=await client.from('kemolux_orders').update({order_status:'Completed',completed_at:new Date().toISOString()}).eq('id',id);if(error)throw error;await load();}catch(err){alert('Could not complete order: '+err.message);completeOrder.disabled=false;}return;}
    const deleteOrder=e.target.closest('[data-delete-order]');
    const deleteCustomer=e.target.closest('[data-delete-customer]');
    if(deleteOrder || deleteCustomer){
      const customerMode=!!deleteCustomer;
      const id=customerMode?deleteCustomer.dataset.deleteCustomer:deleteOrder.dataset.deleteOrder;
      const promptText=customerMode
        ? 'Delete this customer profile and ALL of their orders and payment records? This cannot be undone.'
        : 'Delete this order and its payment records? This cannot be undone.';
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

  });
  document.addEventListener('submit',async e=>{
    const form=e.target.closest('[data-record-payment]');if(!form)return;
    e.preventDefault();
    const orderId=form.dataset.recordPayment;
    const fd=new FormData(form);
    const amountPaid=Number(fd.get('amount_paid'));
    const paidOn=String(fd.get('paid_on')||'');
    const order=orderFor(orderId);
    const orderRows=items.filter(i=>i.order_id===orderId);
    const total=Number(order?.order_total||orderRows.reduce((n,i)=>n+Number(i.line_total||Number(i.unit_price)*Number(i.quantity)),0));
    if(!Number.isFinite(amountPaid)||amountPaid<0||amountPaid>total+0.005){alert('Enter a valid total amount paid between ₦0 and the order total.');return;}
    if(!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)){alert('Choose the date the payment was received or updated.');return;}
    const submit=form.querySelector('button[type="submit"]');if(submit){submit.disabled=true;submit.textContent='SAVING…';}
    try{
      const {data,error}=await client.rpc('kemolux_admin_update_order_payment',{
        p_order_id:orderId,
        p_amount_paid:Number(amountPaid.toFixed(2)),
        p_paid_on:paidOn
      });
      if(error)throw error;
      if(!data||data.success!==true)throw new Error(data?.message||'The database did not confirm the payment update.');
      await load();
      alert('Payment information updated successfully.');
    }catch(err){
      alert('Payment update failed: '+err.message+' Make sure the V4 SQL migration has been run and your account has app_metadata.role=admin.');
      if(submit){submit.disabled=false;submit.textContent='UPDATE PAYMENT';}
    }
  });
  document.addEventListener('change',async e=>{
    const select=e.target.closest('[data-fulfilment]');if(!select)return;
    const id=select.dataset.fulfilment,value=select.value;
    if(value==='Part-paid'||value==='Payment confirmed'){
      const confirmButton=document.querySelector(`[data-manual-confirm=\"${CSS.escape(id)}\"]`);
      if(confirmButton){confirmButton.click();} else {alert('Use Confirm Bank Payment to record the amount received.');}
      return;
    }
    const patch={order_status:value};if(value==='Completed')patch.completed_at=new Date().toISOString();if(value==='Delivered')patch.delivered_at=new Date().toISOString();
    select.disabled=true;try{const {error}=await client.from('kemolux_orders').update(patch).eq('id',id);if(error)throw error;await load();}catch(err){alert('Could not update order status: '+err.message);select.disabled=false;}
  });
  async function syncItemSchedule(itemId){
    const rows=schedules.filter(s=>s.order_item_id===itemId)
      .sort((a,b)=>Number(a.sequence_number||0)-Number(b.sequence_number||0));
    let legacyConfirmed=payments.filter(p=>p.order_item_id===itemId&&!p.schedule_id&&p.payment_kind!=='initial'&&p.verification_status==='Confirmed')
      .reduce((n,p)=>n+Number(p.amount),0);
    for(const row of rows){
      const linked=payments.filter(p=>p.schedule_id===row.id&&p.verification_status==='Confirmed')
        .reduce((n,p)=>n+Number(p.amount),0);
      const allocated=Math.min(Number(row.amount||0),linked+legacyConfirmed);
      legacyConfirmed=Math.max(0,legacyConfirmed-Math.max(0,Number(row.amount||0)-linked));
      const nextStatus=allocated+0.005>=Number(row.amount||0)?'Paid':'Due';
      if(row.status!==nextStatus){
        const {error}=await client.from('kemolux_installment_schedule').update({status:nextStatus}).eq('id',row.id);
        if(error)throw error;
      }
    }
  }
  async function syncOrderTotals(orderId){
    const orderItems=items.filter(i=>i.order_id===orderId);let totalPaid=0,pendingAmount=0;
    orderItems.forEach(i=>itemPayments(i.id).forEach(p=>{if(p.verification_status==='Confirmed')totalPaid+=Number(p.amount);else if(p.verification_status==='Awaiting verification')pendingAmount+=Number(p.amount);}));
    const order=orderFor(orderId);const patch={verified_paid:Number(totalPaid.toFixed(2)),pending_verification:Number(pendingAmount.toFixed(2))};
    if(!['Completed','Delivered'].includes(order?.order_status)){if(totalPaid>=Number(order?.order_total||0))patch.order_status='Payment confirmed';else if(totalPaid>0)patch.order_status='Part-paid';}
    const {error}=await client.from('kemolux_orders').update(patch).eq('id',orderId);if(error)throw error;
  }
})();
