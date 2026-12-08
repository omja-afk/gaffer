import { h, mount } from '../../core/dom.js';
import { edition, otherEdition } from '../../core/edition.js';
import { discardLegacyData, legacyData } from '../../core/legacy-storage.js';
import { toast, modal, closeModal } from '../components.js';
import * as cloud from '../../core/cloud.js';

export function legacyCleanup() {
  const legacy = legacyData();
  if (!legacy) return null;
  const label = legacy.count + (legacy.count === 1 ? ' old browser career' : ' old browser careers');
  const button = h('button.btn.sm', { onclick: () => modal({
    title: 'Clear old browser data?', size: 'narrow',
    body: h('p', 'Permanently delete ' + label + ' and the old GAFFER settings from this browser?'),
    actions: [h('button.btn', { onclick: closeModal }, 'Cancel'), h('button.btn.danger', { onclick: () => {
      try { discardLegacyData(); closeModal(); button.remove(); toast('Old browser data cleared'); }
      catch (err) { toast(err.message, 'bad'); }
    } }, 'Permanently delete')],
  }) }, 'Clear old browser data');
  return button;
}

export function renderLogin(root, onSignedIn, { newCareer = false, back } = {}) {
  const ui = { email: '', password: '', busy: '' };
  const draw = () => mount(root, h('main.setup.account-gate', h('div.login-card',
    h('div.setup-brand.compact', h('div', h('div.setup-mark', 'GAFFER'), h('div.setup-tag', edition().label))),
    h('h1', 'Sign in to play'), h('p.dim', 'Your careers follow your account.'),
    authForm(ui, draw, onSignedIn, newCareer), legacyCleanup(),
    h('footer', back && h('button.btn.sm', { onclick: back }, 'Back to home'), h('a', { href: otherEdition().href }, otherEdition().label),
      h('a', { href: new URL('../../../privacy.html', import.meta.url).href }, 'Privacy')))));
  draw();
}

function authForm(ui, draw, onSignedIn, newCareer) {
  const emailInput = h('input.input', {
    type: 'email', placeholder: 'you@example.com', value: ui.email, autocomplete: 'username', 'aria-label': 'Email',
    oninput: (e) => { ui.email = e.target.value; },
  });
  const pwInput = h('input.input', {
    type: 'password', placeholder: 'password', value: ui.password,
    autocomplete: 'current-password', 'aria-label': 'Password',
    oninput: (e) => { ui.password = e.target.value; },
    onkeydown: (e) => { if (e.key === 'Enter') go(false); },
  });

  const setBusy = (what) => { ui.busy = what; draw(); };

  async function google() {
    if (ui.busy) return;
    setBusy('google');
    try {
      await cloud.startGoogleSignIn(null, newCareer);
      // Back from Google's chooser may restore this exact form from the browser cache.
      window.addEventListener('pageshow', () => setBusy(''), { once: true });
    } catch (err) {
      setBusy('');
      toast(err.message, 'bad');
    }
  }

  async function go(creating) {
    if (ui.busy) return;
    if (!ui.email.trim() || !ui.password) {
      toast('Enter an email and a password.', 'warn');
      return;
    }
    setBusy(creating ? 'create' : 'signin');
    try {
      if (creating) {
        const r = await cloud.signUp(ui.email, ui.password);
        if (!r.confirmed) {
          ui.busy = '';
          toast('Account created — confirm the email, then sign in.', 'warn');
          draw();
          return;
        }
      } else {
        await cloud.signIn(ui.email, ui.password);
      }
      ui.password = '';
      await onSignedIn();
    } catch (err) {
      ui.busy = '';
      toast(String(err.message || err), 'bad');
      draw();
    }
  }

  return h('div.panel-body',
    h('button.google-sign-in', { onclick: google, disabled: !!ui.busy },
      h('img', { src: new URL('../../../assets/brand/google-g.png', import.meta.url).href, alt: '', width: 20, height: 20 }),
      ui.busy === 'google' ? 'Opening Google…' : 'Continue with Google'),
    h('details.email-login', { open: !!ui.emailOpen, ontoggle: e => { ui.emailOpen = e.target.open; } },
      h('summary', 'Sign in with email'),
    h('div.field', h('label', 'Email'), emailInput),
    h('div.field', { style: { marginTop: '10px' } }, h('label', 'Password'), pwInput),
    h('div', { style: { display: 'flex', gap: '8px', marginTop: '14px', flexWrap: 'wrap' } },
      h('button.btn.pri', { onclick: () => go(false), disabled: !!ui.busy },
        ui.busy === 'signin' ? 'Signing in…' : 'Sign in'),
      h('button.btn', { onclick: () => go(true), disabled: !!ui.busy },
        ui.busy === 'create' ? 'Creating…' : 'Create account'),
      h('button.btn.sm', {
        onclick: async () => {
          if (!ui.email.trim()) { toast('Enter your email first.', 'warn'); return; }
          try {
            await cloud.sendPasswordReset(ui.email);
            toast('If your account can receive a reset email, check your inbox.');
          } catch (err) { toast(String(err.message || err), 'bad'); }
        },
      }, 'Reset password'))));
}

export function handleAccountLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!params.has('access_token') && !params.has('error_description')) return;
  history.replaceState(null, '', location.pathname + location.search);
  if (params.has('error_description')) {
    toast(params.get('error_description'), 'bad');
    return;
  }
  if (params.get('type') !== 'recovery') {
    toast('Email confirmed. Sign in to your GAFFER account.');
    return;
  }
  const password = h('input.input', {
    type: 'password', autocomplete: 'new-password', 'aria-label': 'New password',
  });
  const message = h('p', { role: 'status' });
  const submit = h('button.btn.pri', { onclick: async () => {
    if (!password.value) { message.textContent = 'Enter a new password.'; return; }
    submit.disabled = true;
    try {
      await cloud.changeRecoveredPassword(params.get('access_token'), password.value);
      closeModal();
      toast('Password updated. Sign in with your new password.');
    } catch (err) {
      message.textContent = err.message;
      submit.disabled = false;
    }
  } }, 'Update password');
  modal({
    title: 'Reset your GAFFER password', size: 'narrow',
    body: h('div', h('label.field', 'New password', password), message), actions: [submit],
  });
}
