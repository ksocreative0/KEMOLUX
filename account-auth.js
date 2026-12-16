(function () {
  'use strict';
  const client = window.kemoluxSupabase;
  const form = document.getElementById('customerAuthForm');
  const authView = document.getElementById('accountAuthView');
  const dashboard = document.getElementById('accountDashboard');
  const status = document.getElementById('authStatus');
  const deliveryForm = document.getElementById('deliveryForm');
  const deliveryStatus = document.getElementById('deliveryStatus');
  const ordersRoot = document.getElementById('accountOrders');
  const paymentsRoot = document.getElementById('accountPayments');
  const checkoutButton = document.getElementById('continueCheckoutButton');
  const params = new URLSearchParams(location.search);
  const next = params.get('next') === 'checkout.html' ? 'checkout.html' : '';
  if (next && checkoutButton) checkoutButton.hidden = false;
  const registerLink = document.getElementById('showRegister');
  if (registerLink && next) registerLink.href = 'register.html?next=checkout.html';
  const money = n => '₦' + Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 });
  const safe = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = d => d ? new Date(d).toLocaleDateString('en-NG', {day:'numeric',month:'short',year:'numeric'}) : '—';
  let activeUser = null;
  let profile = null;
  let orderItems = [];
  let schedules = [];
  let payments = [];

  async function ensureProfile(user, values = {}) {
    if (!profile) {
      const existing = await client.from('kemolux_customers').select('*').eq('id', user.id).maybeSingle();
      if (existing.error) throw existing.error;
      profile = existing.data || null;
    }
    const payload = {
      id: user.id,
      full_name: values.full_name || user.user_metadata?.full_name || profile?.full_name || '',
      email: user.email || '',
      phone: values.phone || user.user_metadata?.phone || profile?.phone || '',
      delivery_address: values.delivery_address || profile?.delivery_address || ''
    };
    const { data, error } = await client.from('kemolux_customers').upsert(payload, { onConflict: 'id' }).select().single();
    if (error) throw error;
    profile = data;
    return data;
  }

  function showDashboard(user) {
    activeUser = user;
    authView.hidden = true;
    dashboard.hidden = false;
    document.getElementById('accountSignedInAs').textContent = user.email || '';
    if (checkoutButton) checkoutButton.hidden = !next;
  }

  function renderDelivery() {
    if (!profile || !deliveryForm) return;
    deliveryForm.elements.full_name.value = profile.full_name || '';
    deliveryForm.elements.email.value = profile.email || activeUser.email || '';
    deliveryForm.elements.phone.value = profile.phone || '';
    deliveryForm.elements.delivery_address.value = profile.delivery_address || '';
  }

  async function loadDashboard() {
    if (!client || !activeUser) return;
    try {
      const p = await client.from('kemolux_customers').select('*').eq('id', activeUser.id).maybeSingle();
      if (p.error) throw p.error;
      profile = p.data || await ensureProfile(activeUser);
      renderDelivery();
      const [oi, sc, pa] = await Promise.all([
        client.from('kemolux_order_items').select('id,order_id,product_title,product_image_url,quantity,unit_price,line_total,selected_varieties,kemolux_orders!inner(id,customer_id,order_status,created_at,completed_at,delivered_at,verified_paid,pending_verification,order_total,payment_type)').eq('kemolux_orders.customer_id', activeUser.id).order('id', {ascending:false}),
        client.from('kemolux_installment_schedule').select('id,order_id,order_item_id,sequence_number,due_at,amount,status').order('due_at'),
        client.from('kemolux_payments').select('id,order_id,order_item_id,amount,receipt_path,verification_status,submitted_at,verified_at').order('submitted_at', {ascending:false})
      ]);
      if (oi.error) throw oi.error;
      if (sc.error) throw sc.error;
      if (pa.error) throw pa.error;
      orderItems = oi.data || [];
      const orderIds = new Set(orderItems.map(x => x.order_id));
      schedules = (sc.data || []).filter(x => orderIds.has(x.order_id));
      payments = (pa.data || []).filter(x => orderIds.has(x.order_id));
      renderOrders();
      renderPayments();
    } catch (e) {
      if (status) status.textContent = 'Your account opened, but some information could not load: ' + e.message;
      console.error(e);
    }
  }

  function confirmedFor(itemId) {
    return payments.filter(p => p.order_item_id === itemId && p.verification_status === 'Confirmed').reduce((n,p) => n + Number(p.amount), 0);
  }
  function pendingFor(itemId) {
    return payments.filter(p => p.order_item_id === itemId && p.verification_status === 'Awaiting verification').reduce((n,p) => n + Number(p.amount), 0);
  }
  function itemBalance(item) { return Math.max(0, Number(item.line_total || Number(item.unit_price) * Number(item.quantity)) - confirmedFor(item.id)); }
  function availableToSubmit(item) { return Math.max(0, itemBalance(item) - pendingFor(item.id)); }
  function varietyText(item) {
    const v = item.selected_varieties || [];
    if (Array.isArray(v)) return v.map(x => typeof x === 'string' ? x : [x.name,x.value].filter(Boolean).join(': ')).join(', ') || '—';
    return safe(v);
  }

  function renderOrders() {
    if (!orderItems.length) { ordersRoot.innerHTML = '<p class="account-empty">You have not placed an order yet.</p>'; return; }
    ordersRoot.innerHTML = `<div class="account-order-grid">${orderItems.map(i => {
      const total = Number(i.line_total || Number(i.unit_price) * Number(i.quantity));
      const paid = confirmedFor(i.id);
      const balance = Math.max(0,total-paid);
      const img = i.product_image_url ? `<img class="account-order-image" src="${safe(i.product_image_url)}" alt="">` : '<div class="account-order-image account-order-placeholder">KÉMOLUX</div>';
      const order = i.kemolux_orders || {};
      const status = order.order_status === 'Cancelled' ? '<span class="status-pending">Cancelled</span>' : balance <= 0 ? '<span class="status-paid">Paid in full</span>' : '<span class="status-pending">Payment pending</span>';
      const hasPayment = payments.some(p => p.order_id === i.order_id);
      const canCancel = !hasPayment && Number(order.verified_paid || 0) === 0 && Number(order.pending_verification || 0) === 0 && !['Cancelled','Completed','Delivered'].includes(order.order_status);
      const cancelAction = canCancel ? `<button type="button" class="button outline account-cancel-order" data-cancel-order="${safe(i.order_id)}">CANCEL ORDER</button>` : '';
      const paymentNote = hasPayment && order.order_status !== 'Cancelled' ? '<small>Payment submitted or recorded. Contact KÉMOLUX for cancellation/refund assistance.</small>' : '';
      return `<article class="account-order-card"><div class="account-order-top">${img}<div class="account-order-title"><b>${safe(i.product_title)}</b><small>Qty ${i.quantity} · ${safe(varietyText(i))}</small><small>Ordered ${date(order.created_at)}</small></div>${status}</div><div class="account-order-metrics"><div><small>Order total</small><b>${money(total)}</b></div><div><small>Confirmed paid</small><b>${money(paid)}</b></div><div><small>Outstanding</small><b>${money(balance)}</b></div></div><small class="account-order-status">${safe(order.order_status || 'Pending')}</small><div class="account-order-controls">${cancelAction}${paymentNote}</div></article>`;
    }).join('')}</div>`;
  }

  function renderPayments() {
    const rows = [];
    orderItems.forEach(item => {
      const itemSchedules = schedules.filter(s => s.order_item_id === item.id);
      itemSchedules.forEach(s => rows.push({item, schedule:s}));
      if (!itemSchedules.length && itemBalance(item) > 0) rows.push({item, schedule:null});
    });
    rows.sort((a,b) => {
      const ad = a.schedule?.due_at || '9999-12-31';
      const bd = b.schedule?.due_at || '9999-12-31';
      return ad.localeCompare(bd) || String(a.item.product_title).localeCompare(String(b.item.product_title));
    });
    if (!rows.length) { paymentsRoot.innerHTML = '<p class="account-empty">No outstanding payments. Your completed payments will remain in your order history.</p>'; return; }
    const today = new Date(); today.setHours(0,0,0,0);
    paymentsRoot.innerHTML = `<div class="account-installment-list">${rows.map(({item,schedule}) => {
      const balance = itemBalance(item);
      const scheduled = Number(schedule?.amount || balance);
      const amount = Math.min(scheduled, balance);
      const isPaid = schedule?.status === 'Paid' || balance <= 0;
      const awaiting = pendingFor(item.id) > 0;
      const overdue = !isPaid && !!schedule?.due_at && new Date(`${schedule.due_at}T00:00:00`) < today;
      const paymentStatus = isPaid ? 'Paid' : (awaiting ? 'Receipt awaiting confirmation' : (overdue ? 'Overdue' : (schedule?.status || 'Outstanding')));
      const action = isPaid ? '<span class="status-paid">Completed</span>' : (awaiting ? '<span class="status-pending">Receipt submitted — awaiting confirmation</span>' : `<form class="payment-submit" data-item-payment="${item.id}" data-schedule="${schedule?.id || ''}"><input name="amount" type="number" min="1" max="${availableToSubmit(item)}" step="1" value="${Math.max(1,Math.min(amount,availableToSubmit(item)))}" required aria-label="Amount to pay"><input name="receipt" type="file" accept="image/*,.pdf" required aria-label="Payment receipt"><button class="button dark" type="submit">PAY NOW</button></form>`);
      return `<article class="account-installment-card ${overdue ? 'is-overdue' : ''}"><div class="installment-card-heading"><div><b>${safe(item.product_title)}</b><small>${safe(varietyText(item))}${schedule ? ` · Payment ${schedule.sequence_number}` : ''}</small></div><b>${money(amount)}</b></div><div class="installment-card-meta"><span>Due date: <b>${schedule ? date(schedule.due_at) : 'Pay anytime'}</b></span><span class="installment-status ${overdue ? 'overdue' : isPaid ? 'paid' : ''}">Status: ${safe(paymentStatus)}</span></div><div class="installment-card-action">${action}</div></article>`;
    }).join('')}</div><p class="subline">Paid totals include only payments confirmed by KÉMOLUX. Receipts awaiting review do not reduce your balance.</p>`;
  }

  if (form) form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!client) { status.textContent = 'Supabase is not connected yet. Add your project URL and public anon/publishable key.'; return; }
    status.textContent = 'Signing in…';
    const fd = new FormData(form);
    const {data,error} = await client.auth.signInWithPassword({email:fd.get('email'),password:fd.get('password')});
    if (error) { status.textContent = error.message; return; }
    try { await ensureProfile(data.user); } catch(err) { status.textContent = 'Signed in, but profile could not be loaded: '+err.message; return; }
    status.textContent = '';
    showDashboard(data.user);
    await loadDashboard();
    if (next) location.href = 'checkout.html';
  });

  if (deliveryForm) deliveryForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (!client || !activeUser) return;
    deliveryStatus.textContent = 'Saving…';
    const values = Object.fromEntries(new FormData(deliveryForm).entries());
    try {
      const {data,error} = await client.from('kemolux_customers').upsert({id:activeUser.id,email:activeUser.email,full_name:values.full_name,phone:values.phone,delivery_address:values.delivery_address},{onConflict:'id'}).select().single();
      if (error) throw error;
      profile = data;
      deliveryStatus.textContent = 'Your delivery details have been updated.';
    } catch(err) { deliveryStatus.textContent = 'Could not save details: '+err.message; }
  });

  if (ordersRoot) ordersRoot.addEventListener('click', async e => {
    const button = e.target.closest('[data-cancel-order]');
    if (!button) return;
    const orderId = button.dataset.cancelOrder;
    const orderItemsForOrder = orderItems.filter(item => item.order_id === orderId);
    const hasAnyPayment = payments.some(payment => payment.order_id === orderId);
    const order = orderItemsForOrder[0]?.kemolux_orders;
    if (!order || hasAnyPayment || Number(order.verified_paid || 0) > 0 || Number(order.pending_verification || 0) > 0) {
      alert('This order cannot be cancelled online because a payment has been submitted or recorded. Please contact KÉMOLUX for assistance.');
      return;
    }
    if (!confirm('Cancel this order? This is only available before any payment is submitted.')) return;
    button.disabled = true; button.textContent = 'CANCELLING…';
    try {
      const {data,error} = await client.from('kemolux_orders').update({order_status:'Cancelled'}).eq('id',orderId).eq('customer_id',activeUser.id).eq('verified_paid',0).eq('pending_verification',0).select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('This order is no longer eligible for cancellation.');
      await loadDashboard();
    } catch (err) {
      alert('Could not cancel order: ' + err.message);
      button.disabled = false; button.textContent = 'CANCEL ORDER';
    }
  });

  if (paymentsRoot) paymentsRoot.addEventListener('submit', async e => {
    const f = e.target.closest('form[data-item-payment]');
    if (!f) return;
    e.preventDefault();
    if (!client || !activeUser) return;
    const itemId = f.dataset.itemPayment;
    const item = orderItems.find(x => x.id === itemId);
    const file = f.elements.receipt.files[0];
    const amount = Number(f.elements.amount.value);
    if (!item || !file || amount <= 0 || amount > availableToSubmit(item) || pendingFor(item.id) > 0) return;
    const button = f.querySelector('button'); if (button.disabled) return; button.disabled = true; button.textContent = 'SUBMITTING…';
    try {
      const bytes = await file.arrayBuffer();
      const receiptHash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase();
      const path = `${activeUser.id}/${item.order_id}/${item.id}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
      const {error:uploadError} = await client.storage.from('payment-receipts').upload(path,file,{contentType:file.type || 'application/octet-stream',upsert:false});
      if (uploadError) throw uploadError;
      const {error} = await client.from('kemolux_payments').insert({order_id:item.order_id,order_item_id:item.id,amount,receipt_path:path,receipt_sha256:receiptHash,verification_status:'Awaiting verification',payment_kind:'installment',receipt_file_name:file.name});
      if (error) {
        await client.storage.from('payment-receipts').remove([path]);
        if (error.code === '23505') throw new Error('This receipt has already been submitted. Please upload a new, unused payment receipt.');
        throw error;
      }
      deliveryStatus.textContent = '';
      alert('Your payment receipt has been submitted for confirmation.');
      await loadDashboard();
    } catch(err) { alert('Payment could not be submitted: '+err.message); button.disabled=false; button.textContent='PAY NOW'; }
  });

  const signOut = document.getElementById('accountSignOut');
  if (signOut) signOut.addEventListener('click', async () => { if (client) await client.auth.signOut(); activeUser=null; profile=null; orderItems=[]; schedules=[]; payments=[]; dashboard.hidden=true; authView.hidden=false; form?.reset(); });

  (async function restore() {
    if (!client) { if(status) status.textContent='Connect Supabase to sign in or create your account.'; return; }
    const {data} = await client.auth.getSession();
    if (data.session) {
      try { await ensureProfile(data.session.user); showDashboard(data.session.user); if (next) { location.href='checkout.html'; return; } await loadDashboard(); } catch(e) { if(status) status.textContent=e.message; }
    }
  })();
})();
