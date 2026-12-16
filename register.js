(function(){
  const client=window.kemoluxSupabase, form=document.getElementById('customerRegisterForm'), status=document.getElementById('registerStatus');
  if(!form)return;
  const back=document.getElementById('backToLogin');
  if(back && new URLSearchParams(location.search).get('next')==='checkout.html') back.href='account.html?next=checkout.html';
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(!client){status.textContent='Supabase is not connected. Add your project URL and public anon/publishable key first.';return;}
    const b=form.querySelector('button[type="submit"]');b.disabled=true;b.textContent='CREATING ACCOUNT…';status.textContent='';
    const v=Object.fromEntries(new FormData(form).entries());
    try{
      const {data,error}=await client.auth.signUp({email:v.email,password:v.password,options:{data:{full_name:v.full_name,phone:v.phone}}});
      if(error)throw error;
      if(data.session){
        const {error:profileError}=await client.from('kemolux_customers').upsert({id:data.user.id,full_name:v.full_name,email:v.email,phone:v.phone,delivery_address:''},{onConflict:'id'});
        if(profileError)throw profileError;
        status.textContent='Your account is ready. Taking you to your account…';
        location.href='account.html'+(new URLSearchParams(location.search).get('next')==='checkout.html'?'?next=checkout.html':'');
      }else{
        status.textContent='Account created. Check your email to confirm your address, then sign in.';
      }
    }catch(err){status.textContent=err.message;}finally{b.disabled=false;b.textContent='CREATE ACCOUNT';}
  });
})();
