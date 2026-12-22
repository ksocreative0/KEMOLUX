(function () {
  'use strict';

  const client = window.kemoluxSupabase;
  const lock = document.getElementById('adminLock');
  const app = document.getElementById('adminApp');
  const form = document.getElementById('adminLoginForm');
  const message = document.getElementById('adminLoginError');
  const signOutButton = document.getElementById('adminSignOut');

  function showMessage(text) {
    if (message) message.textContent = text || '';
  }

  function showDashboard() {
    if (lock) lock.hidden = true;
    if (app) app.hidden = false;
    setupTabs();
    document.dispatchEvent(new Event('kemolux:admin-ready'));
  }

  function setupTabs() {
    const links = [...document.querySelectorAll('[data-admin-tab]')];
    const panels = [...document.querySelectorAll('.admin-panel')];

    function activate(requestedId) {
      const exists = panels.some(panel => panel.id === requestedId);
      const activeId = exists ? requestedId : 'overview';

      panels.forEach(panel => {
        panel.classList.toggle('is-active', panel.id === activeId);
      });

      links.forEach(link => {
        link.classList.toggle(
          'selected',
          link.dataset.adminTab === activeId
        );
      });

      history.replaceState(null, '', '#' + activeId);
    }

    links.forEach(link => {
      link.addEventListener('click', event => {
        event.preventDefault();
        activate(link.dataset.adminTab);
      });
    });

    activate(location.hash.slice(1) || 'overview');
  }

  async function verifySession() {
    if (!client) {
      showMessage('Supabase is not configured. Add the project URL and publishable/anon key in supabase-config.js.');
      return;
    }

    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;

      const session = data.session;
      if (!session) return;

      if (session.user.app_metadata?.role === 'admin') {
        showDashboard();
      } else {
        await client.auth.signOut();
        showMessage('This account does not have administrator access.');
      }
    } catch (error) {
      console.error('Session check failed:', error);
      showMessage('Could not verify session: ' + error.message);
    }
  }

  if (form) {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      showMessage('');

      if (!client) {
        showMessage('Supabase client is not initialized. Check supabase-config.js and script order.');
        return;
      }

      const email = form.elements.email?.value.trim();
      const password = form.elements.password?.value;
      if (!email || !password) {
        showMessage('Enter your email and password.');
        return;
      }

      const button = form.querySelector('[type="submit"]');
      if (button) button.disabled = true;
      showMessage('Connecting to Supabase…');

      try {
        const { data, error } = await client.auth.signInWithPassword({
          email,
          password
        });

        if (error) throw error;

        const user = data.user || data.session?.user;
        if (!user) throw new Error('Supabase did not return a user.');

        if (user.app_metadata?.role !== 'admin') {
          await client.auth.signOut();
          throw new Error('This account is not assigned the admin role.');
        }

        showMessage('');
        showDashboard();
      } catch (error) {
        console.error('Admin sign-in failed:', error);
        showMessage('Login failed: ' + (error.message || 'Unknown error.'));
      } finally {
        if (button) button.disabled = false;
      }
    });
  } else {
    console.error('Admin login form #adminLoginForm was not found.');
  }

  if (signOutButton) {
    signOutButton.addEventListener('click', async () => {
      try {
        if (client) {
          const { error } = await client.auth.signOut();
          if (error) throw error;
        }
        location.reload();
      } catch (error) {
        console.error('Sign-out failed:', error);
        showMessage('Sign-out failed: ' + error.message);
      }
    });
  }

  verifySession();
})();
