import { body, rpc, send, session, newToken } from '../lib/supabase.mjs';

export default async function handler(req, res) {
  try {
    const actor = await session(req);
    if (!actor) return send(res, 401, { error: 'Session expired. Sign in again.' });
    if (actor.role !== 'Admin') return send(res, 403, { error: 'Administrator access required' });
    if (req.method === 'GET') return send(res, 200, { staff: await rpc('pos_manage_staff', { p_action: 'list', p_id: '', p_name: '', p_role: '', p_pin: '', p_active: true }) });
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
    const input = await body(req);
    const action = input.action === 'create' ? 'create' : input.action === 'update' ? 'update' : '';
    if (!action) return send(res, 400, { error: 'Unknown staff action' });
    const person = await rpc('pos_manage_staff', {
      p_action: action,
      p_id: action === 'create' ? newToken().slice(0, 20) : String(input.id || ''),
      p_name: String(input.name || '').trim(),
      p_role: String(input.role || 'Cashier'),
      p_pin: input.pin == null ? null : String(input.pin),
      p_active: Boolean(input.active),
    });
    return send(res, 200, { staff: person });
  } catch (error) {
    console.error('POS staff:', error.message);
    return send(res, 400, { error: error.message || 'Could not update staff' });
  }
}
