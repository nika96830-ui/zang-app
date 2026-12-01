const productionOrigins = ['https://zang.phoyenix.com', 'https://seyra-chi.vercel.app'];

export function corsFor(request, setting) {
  const allowedOrigins = setting?.trim()
    ? setting.split(',').map((origin) => new URL(origin.trim()).origin)
    : productionOrigins;
  const origin = request.headers.get('Origin');
  const allowed = !origin || allowedOrigins.includes(origin);
  const headers = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  if (origin && allowed) headers['Access-Control-Allow-Origin'] = origin;
  return { allowed, headers };
}
