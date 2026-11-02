export function badRequest(message) {
  return Object.assign(new Error(message), { status: 400 });
}
export function validateId(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw badRequest('id must be a UUID.');
  }
}
export function locationPoint(body) {
  const { latitude, longitude } = body || {};
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw badRequest('Valid latitude and longitude are required.');
  }
  return `SRID=4326;POINT(${longitude} ${latitude})`;
}
export async function queryResult(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}
export function routeFailure(res, error) {
  return res.status(error.status === 400 ? 400 : 500).json({
    error: error.status === 400 ? error.message : 'Unable to process request.'
  });
}
