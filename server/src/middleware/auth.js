import { supabaseAdmin } from '../config/supabaseClient.js';

export async function authenticateUser(req, res, next) {
  const authorization = req.headers.authorization;
  if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing or invalid token format.' });
  }
  try {
    let authentication;
    try {
      authentication = await supabaseAdmin.auth.getUser(authorization.slice(7));
    } catch {
      return res.status(401).json({ error: 'Unauthorized: Invalid or expired token.' });
    }
    const { data: { user } = {}, error: authError } = authentication;
    if (authError || !user) {
      return res.status(401).json({ error: 'Unauthorized: Invalid or expired token.' });
    }
    const { data: profile, error: profileError } = await supabaseAdmin.from('profiles')
      .select('id, full_name, phone, role').eq('id', user.id).maybeSingle();
    if (profileError) throw profileError;
    if (!profile) return res.status(403).json({ error: 'Forbidden: User profile not registered.' });
    let staffRecord;
    if (profile.role === 'hospital_staff') {
      const { data, error } = await supabaseAdmin.from('hospital_staff')
        .select('hospital_id, staff_role').eq('user_id', user.id).maybeSingle();
      if (error) throw error;
      staffRecord = data;
    }
    req.user = {
      id: user.id, email: user.email, fullName: profile.full_name,
      phone: profile.phone, role: profile.role, hospitalId: staffRecord?.hospital_id || null
    };
    return next();
  } catch {
    return res.status(500).json({ error: 'Unable to authenticate user.' });
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Unauthorized.' });
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: Access requires one of [${allowedRoles.join(', ')}]. Your role is '${req.user.role}'.`
      });
    }
    return next();
  };
}
