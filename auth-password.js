/* Miss & Skuggan: password login add-on. Keeps original app.js and encryption untouched. */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
const existingClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = id => document.getElementById(id);
const signIn = $('signIn');
const email = $('email');
const loginMessage = $('loginMsg');
if (!signIn || !email) throw new Error('Login elements not found. Check index.html.');
const loginLabel = document.createElement('label');
loginLabel.textContent = 'Personligt lösenord';
const password = document.createElement('input');
password.type = 'password'; password.id = 'personalPassword';
password.autocomplete = 'current-password'; password.required = true; password.minLength = 12;
loginLabel.appendChild(password);
signIn.before(loginLabel);
signIn.textContent = 'Logga in';
const helper = document.createElement('p');
helper.className = 'muted';
helper.textContent = 'Använd ditt personliga lösenord. Den gemensamma frasen används sedan för att låsa upp innehållet.';
signIn.after(helper);
let busy = false;
// Capture prevents the old Magic Link onclick in app.js from running.
signIn.addEventListener('click', async event => {
  event.preventDefault(); event.stopImmediatePropagation();
  if (busy) return;
  const address = email.value.trim(); const pass = password.value;
  if (!address || !pass) { loginMessage.textContent = 'Ange e-post och personligt lösenord.'; return; }
  busy = true; signIn.disabled = true;
  try {
    const { error } = await existingClient.auth.signInWithPassword({ email: address, password: pass });
    loginMessage.textContent = error ? 'Inloggningen misslyckades. Kontrollera uppgifterna.' : 'Inloggad. Lås upp med den gemensamma frasen.';
    if (!error) { password.value = ''; location.reload(); }
  } catch { loginMessage.textContent = 'Inloggningen misslyckades. Försök igen.'; }
  finally { busy = false; signIn.disabled = false; }
}, true);
// Existing users can set their password without another email while already signed in.
const unlock = $('unlock');
if (unlock) {
  const section = document.createElement('div');
  section.className = 'password-setup';
  const title = document.createElement('h3'); title.textContent = 'Personligt inloggningslösenord';
  const intro = document.createElement('p'); intro.textContent = 'Första gången: välj ett unikt personligt lösenord. Detta är INTE er gemensamma krypteringsfras.';
  const label = document.createElement('label'); label.textContent = 'Nytt personligt lösenord';
  const newPassword = document.createElement('input');
  newPassword.type = 'password'; newPassword.autocomplete = 'new-password'; newPassword.minLength = 12;
  label.appendChild(newPassword);
  const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Spara personligt lösenord';
  const msg = document.createElement('p'); msg.className = 'muted';
  section.append(title,intro,label,button,msg);
  unlock.appendChild(section);
  button.addEventListener('click', async () => {
    if (newPassword.value.length < 12) { msg.textContent = 'Välj minst 12 tecken, helst 20 slumpmässiga tecken.'; return; }
    button.disabled = true;
    try {
      const { data: { user } } = await existingClient.auth.getUser();
      if (!user) { msg.textContent = 'Du behöver först logga in via din redan giltiga session.'; return; }
      const { error } = await existingClient.auth.updateUser({ password: newPassword.value });
      msg.textContent = error ? 'Kunde inte spara: ' + error.message : 'Klart! Ditt personliga lösenord är sparat. Testa efter utloggning.';
      if (!error) newPassword.value = '';
    } catch { msg.textContent = 'Ett fel uppstod. Försök igen.'; }
    finally { button.disabled = false; }
  });
}
