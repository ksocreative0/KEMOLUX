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

  function activateAccountTab(name) {
    document.querySelectorAll('[data-account-tab]').forEach(button => button.classList.toggle('active', button.dataset.accountTab === name));
    document.querySelectorAll('.account-panel').forEach(panel => { panel.hidden = panel.id !== name; });
  }
  document.querySelectorAll('[data-account-tab]').forEach(button => button.addEventListener('click', () => activateAccountTab(button.dataset.accountTab)));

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
      delivery_address: values.delivery_address || profile?.delivery_address || '',
      avatar_url: profile?.avatar_url || user.user_metadata?.avatar_url || null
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
    document.getElementById('accountSignedInAs').textContent = ' ' + (profile?.full_name || user.user_metadata?.full_name || user.email || 'Customer') + '.';
    const avatar=document.getElementById('accountAvatarPreview'); if(avatar && profile?.avatar_url) avatar.src=profile.avatar_url;
    activateAccountTab('orders');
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
      const [oi, pa] = await Promise.all([
        client.from('kemolux_order_items').select('id,order_id,product_title,product_image_url,quantity,unit_price,line_total,selected_varieties,kemolux_orders!inner(id,customer_id,order_status,created_at,completed_at,delivered_at,verified_paid,pending_verification,order_total,payment_type,installment_period,initial_payment,remaining_balance,payment_status)').eq('kemolux_orders.customer_id', activeUser.id).order('id', {ascending:false}),
        client.from('kemolux_payments').select('id,order_id,order_item_id,amount,verification_status,payment_kind,submitted_at,verified_at,paid_on').order('submitted_at', {ascending:false})
      ]);
      if (oi.error) throw oi.error;
      if (pa.error) throw pa.error;
      orderItems = oi.data || [];
      const orderIds = new Set(orderItems.map(x => x.order_id));
      schedules = [];
      payments = (pa.data || []).filter(x => orderIds.has(x.order_id));
      renderOrders();
      renderPayments();
    } catch (e) {
      if (status) status.textContent = 'Your account opened, but some information could not load: ' + e.message;
      console.error(e);
    }
  }

  function itemPayments(itemId) {
    return payments.filter(p => p.order_item_id === itemId);
  }
  function confirmedFor(itemId) {
    return itemPayments(itemId).filter(p => p.verification_status === 'Confirmed')
      .reduce((n,p) => n + Number(p.amount), 0);
  }
  function pendingFor(itemId) {
    return itemPayments(itemId).filter(p => p.verification_status === 'Awaiting verification')
      .reduce((n,p) => n + Number(p.amount), 0);
  }
  function confirmedForSchedule(scheduleId) {
    const schedule = schedules.find(s => s.id === scheduleId);
    if (!schedule) return 0;
    const linked = payments.filter(p => p.schedule_id === scheduleId && p.verification_status === 'Confirmed')
      .reduce((n,p) => n + Number(p.amount), 0);
    const ordered = schedules.filter(s => s.order_item_id === schedule.order_item_id)
      .sort((a,b) => Number(a.sequence_number || 0) - Number(b.sequence_number || 0));
    const index = ordered.findIndex(s => s.id === scheduleId);
    const priorTotal = ordered.slice(0,index).reduce((n,s) => n + Number(s.amount || 0), 0);
    const legacyTotal = payments.filter(p => p.order_item_id === schedule.order_item_id && !p.schedule_id &&
      p.payment_kind !== 'initial' && p.verification_status === 'Confirmed')
      .reduce((n,p) => n + Number(p.amount), 0);
    const legacyAllocated = Math.max(0, Math.min(Number(schedule.amount || 0), legacyTotal - priorTotal));
    return linked + legacyAllocated;
  }
  function pendingForSchedule(scheduleId) {
    return payments.filter(p => p.schedule_id === scheduleId && p.verification_status === 'Awaiting verification')
      .reduce((n,p) => n + Number(p.amount), 0);
  }
  function itemBalance(item) {
    return Math.max(0, Number(item.line_total || Number(item.unit_price) * Number(item.quantity)) - confirmedFor(item.id));
  }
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
      const order = i.kemolux_orders || {};
      const paid = order.verified_paid !== null && order.verified_paid !== undefined ? Number(order.verified_paid) : confirmedFor(i.id);
      const orderTotal = Number(order.order_total || total);
      const balance = Math.max(0,orderTotal-paid);
      const img = i.product_image_url ? `<img class="account-order-image" src="${safe(i.product_image_url)}" alt="${safe(i.product_title)}">` : '<div class="account-order-image account-order-placeholder">KÉMOLUX</div>';
      const status = safe(order.order_status || 'Awaiting confirmation');
      const paymentType = order.payment_type === 'installment' ? 'Installment' : 'Full payment';
      const term = order.payment_type === 'installment' && order.installment_period ? order.installment_period.replace(/:/g,' ') : '—';
      return `<article class="account-order-card">
        <div class="account-order-top">${img}<div class="account-order-title"><b>${safe(i.product_title)}</b><small>Quantity: ${safe(i.quantity)}</small><small>Style: ${safe(varietyText(i))}</small><small>Order: ${safe(i.order_id)} · ${date(order.created_at)}</small></div><span class="${paid>0?'status-paid':'status-pending'}">${status}</span></div>
        <div class="account-order-metrics account-payment-summary"><div><small>Payment type</small><b>${paymentType}</b></div><div><small>Initial payment</small><b>${money(Number(order.initial_payment||0))}</b></div><div><small>Confirmed paid</small><b>${money(paid)}</b></div><div><small>Outstanding amount</small><b>${money(balance)}</b></div><div><small>Payment status</small><b>${safe(order.payment_status || (paid<=0?'unpaid':paid>=orderTotal?'paid':'partially_paid'))}</b></div><div><small>Total weeks</small><b>${safe(term)}</b></div></div>
        <p class="account-payment-contact"></p>
      </article>`;
    }).join('')}</div>`;
  }

  function renderPayments() { /* Further installment follow-up is handled directly by KÉMOLUX. */ }

  if (form) form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!client) { status.textContent = 'Setup needed'; return; }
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

  // Customer-side receipt uploads and payment submissions have been removed. KÉMOLUX confirms payments manually.


  const avatarInput=document.getElementById('accountAvatarFile');
  if(avatarInput) avatarInput.addEventListener('change',async()=>{
    const file=avatarInput.files?.[0]; if(!file||!activeUser)return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){alert('Choose a JPG, PNG or WEBP image up to 5 MB.');avatarInput.value='';return;}
    const path=`${activeUser.id}/profile-${Date.now()}.${file.name.split('.').pop().toLowerCase()}`;
    try{
      const {error:uploadError}=await client.storage.from('customer-avatars').upload(path,file,{contentType:file.type,upsert:true});if(uploadError)throw uploadError;
      const {data}=client.storage.from('customer-avatars').getPublicUrl(path);
      const {data:updated,error}=await client.from('kemolux_customers').update({avatar_url:data.publicUrl}).eq('id',activeUser.id).select().single();if(error)throw error;
      profile=updated;const img=document.getElementById('accountAvatarPreview');if(img)img.src=data.publicUrl;
    }catch(err){alert('Could not save profile photo: '+err.message);}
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
