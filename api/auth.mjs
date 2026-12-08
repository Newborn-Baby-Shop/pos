import { body, config, hash, newToken, rpc, send } from '../lib/supabase.mjs';

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
    const input = await body(req);
    if (input.action === 'login') {
      const pin = String(input.pin || '');
      if (!/^[0-9]{4,8}$/.test(pin)) return send(res, 400, { error: 'Enter a 4 to 8 digit PIN' });
      const { key } = config();
      const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
      const clientKey = hash(`${key}:${ip}`);
      const person = await rpc('pos_verify_pin', { p_pin: pin, p_client_key: clientKey });
      if (!person) return send(res, 401, { error: 'Incorrect PIN or too many attempts. Try again later.' });
      const token = newToken();
      const created = await rpc('pos_create_session', { p_token_hash: hash(token), p_staff_id: person.id });
      if (!created) return send(res, 401, { error: 'Staff account is disabled' });
      return send(res, 200, { token, user: created });
    }
    if (input.action === 'touch' || input.action === 'logout') {
      const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) return send(res, 401, { error: 'Sign in again' });
      if (input.action === 'logout') {
        await rpc('pos_delete_session', { p_token_hash: hash(token) });
        return send(res, 200, { ok: true });
      }
      const user = await rpc('pos_touch_session', { p_token_hash: hash(token) });
      return user ? send(res, 200, { user }) : send(res, 401, { error: 'Session expired. Sign in again.' });
    }
    return send(res, 400, { error: 'Unknown action' });
  } catch (error) {
    console.error('POS auth:', error.message);
    return send(res, 503, { error: 'Cloud sign-in is unavailable. Check the deployment configuration.' });
  }
}
