(async function () {
  const client = window.kemoluxSupabase;
  if (!client) {
    location.replace('account.html?next=checkout.html');
    return;
  }
  try {
    const { data: { session }, error } = await client.auth.getSession();
    if (error || !session) {
      location.replace('account.html?next=checkout.html');
      return;
    }
    document.body.classList.add('checkout-authorized');
    const email = document.querySelector('#checkoutForm [name="email"]');
    if (email) {
      email.value = session.user.email || '';
      email.readOnly = true;
    }
    const name = document.querySelector('#checkoutForm [name="name"]');
    const phone = document.querySelector('#checkoutForm [name="phone"]');
    const address = document.querySelector('#checkoutForm [name="address"]');
    const { data: profile } = await client.from('kemolux_customers').select('full_name,phone,delivery_address').eq('id', session.user.id).maybeSingle();
    if (name) name.value = profile?.full_name || session.user.user_metadata?.full_name || '';
    if (phone) phone.value = profile?.phone || session.user.user_metadata?.phone || '';
    if (address) address.value = profile?.delivery_address || '';
  } catch (err) {
    location.replace('account.html?next=checkout.html');
  }
})();
