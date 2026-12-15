export const API_BASE_URL = import.meta.env.VITE_API_URL || '';
export const SUPABASE_URL = 'https://gjvrebzljhwaheydcbol.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_tiurMWktAz6Qozlc2IRz2Q_UKKzQfR2';

const ADMIN_TOKEN_KEY = 'hotel_admin_token';
const CUSTOMER_TOKEN_KEY = 'hotel_customer_token';
const LEGACY_TOKEN_KEY = 'hotel_token';

// The previous build stored both portals in one key. Discard it once because
// its portal cannot be established safely from the browser alone.
if (typeof window !== 'undefined') localStorage.removeItem(LEGACY_TOKEN_KEY);

export type AuthPortal = 'admin' | 'customer';
export const getActivePortal = (): AuthPortal => typeof window !== 'undefined' && window.location.pathname.startsWith('/admin') ? 'admin' : 'customer';
const tokenKey = (portal: AuthPortal) => portal === 'admin' ? ADMIN_TOKEN_KEY : CUSTOMER_TOKEN_KEY;
export const getToken = (portal: AuthPortal = getActivePortal()): string | null => localStorage.getItem(tokenKey(portal));
export const setToken = (token: string, portal: AuthPortal = getActivePortal()): void => { localStorage.setItem(tokenKey(portal), token); };
export const clearToken = (portal: AuthPortal = getActivePortal()): void => { localStorage.removeItem(tokenKey(portal)); };

export const authFetch = async (path: string, options: RequestInit = {}, portal: AuthPortal = getActivePortal()): Promise<Response> => {
  const token = getToken(portal);
  const headers = new Headers(options.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (!(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  if (response.status === 401) clearToken(portal);
  return response;
};

export const CURRENCY_OPTIONS = [
  { code: "NGN", label: "Nigerian Naira (NGN)" }, { code: "USD", label: "US Dollar (USD)" },
  { code: "GBP", label: "British Pound (GBP)" }, { code: "EUR", label: "Euro (EUR)" },
  { code: "CAD", label: "Canadian Dollar (CAD)" }, { code: "AUD", label: "Australian Dollar (AUD)" },
  { code: "AED", label: "UAE Dirham (AED)" }, { code: "SAR", label: "Saudi Riyal (SAR)" },
  { code: "ZAR", label: "South African Rand (ZAR)" }, { code: "GHS", label: "Ghanaian Cedi (GHS)" },
  { code: "KES", label: "Kenyan Shilling (KES)" },
] as const;
const SELECTED_CURRENCY_KEY = "grand_palais_currency";
export const getSelectedCurrency = (): string => {
  if (typeof window === "undefined") return "NGN";
  return localStorage.getItem(SELECTED_CURRENCY_KEY) || "NGN";
};
export const setSelectedCurrency = (code: string): void => {
  if (typeof window === "undefined") return;
  localStorage.setItem(SELECTED_CURRENCY_KEY, code);
  window.dispatchEvent(new Event("hotel-currency-change"));
};
export const formatHotelPrice = (amount: number | string, currency: string, baseCurrency: string, rates: Record<string, number> = {}): string => {
  const numeric = Number(amount || 0);
  const rate = currency === baseCurrency ? 1 : Number(rates[currency] || 0);
  if (!Number.isFinite(numeric) || !rate) return new Intl.NumberFormat("en", { style: "currency", currency: baseCurrency, maximumFractionDigits: 2 }).format(Number.isFinite(numeric) ? numeric : 0);
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 2 }).format(numeric * rate);
  } catch {
    return currency + " " + (numeric * rate).toLocaleString("en", { maximumFractionDigits: 2 });
  }
};
export interface CurrencySettings {
  base_currency: string;
  enabled_currencies: string[];
  rates: Record<string, number>;
  custom_rates: Record<string, number>;
  rate_updated_at?: string;
  attribution_url?: string;
}

export interface Room {
  id: number;
  room_number: string;
  type: string;
  floor: number;
  capacity: number;
  price_per_night: string;
  currency_code?: string;
  description: string;
  amenities: string;
  images?: string | string[];
  image_url: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}
export interface User {
  id: number; name: string; email: string; phone: string | null; role: string;
  status: string; created_at: string; updated_at: string; portal?: 'admin' | 'customer'; admin_permissions?: string | Record<string, boolean>;
}
export interface ManagedUser extends User {}

export interface Booking {
  id: number; booking_reference: string; user_id: number; room_id: number;
  check_in: string; check_out: string; nights: number; guests: number;
  total_price: string;
  currency_code?: string; exchange_rate?: string | number; allocation_status?: string; offer_status?: string; offered_room_id?: number | null;
  status: 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'completed' | 'cancelled';
  special_requests: string; notes: string | null; created_at: string; updated_at: string;
  guest_name: string; guest_email: string; room_number: string; room_type: string;
  price_per_night: string;
  payment_status?: string | null; payment_method?: string | null; payment_reference?: string | null;
}

const roomImageFallbacks: Record<string, string> = {
  'standard room': 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=1200&q=85',
  'deluxe room': 'https://images.unsplash.com/photo-1566665797739-1674de7a421a?w=1200&q=85',
  suite: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=1200&q=85',
  'family room': 'https://images.unsplash.com/photo-1618773928121-c32242e63f39?w=1200&q=85',
  'executive suite': 'https://images.unsplash.com/photo-1629140727571-9b5c6f6267b4?w=1200&q=85',
};
export const getRoomImages = (room: Pick<Room, 'type' | 'image_url' | 'images'>): string[] => {
  const candidates: string[] = [];
  if (Array.isArray(room.images)) candidates.push(...room.images.map(String));
  else if (room.images) {
    try {
      const parsed = JSON.parse(room.images);
      if (Array.isArray(parsed)) candidates.push(...parsed.map(String));
    } catch { /* Older records may not contain JSON image arrays. */ }
  }
  if (room.image_url) candidates.unshift(room.image_url);
  const valid = [...new Set(candidates.map(value => value.trim()).filter(value => /^https?:\/\//i.test(value) || value.startsWith('/')))];
  if (valid.length) return valid.slice(0, 10);
  return [roomImageFallbacks[room.type.trim().toLowerCase()] || 'https://images.unsplash.com/photo-1571003123894-1f0594d2b5d9?w=1200&q=85'];
};
export const getRoomImage = (room: Pick<Room, 'type' | 'image_url' | 'images'>): string => getRoomImages(room)[0];
export const getRoomAmenities = (value?: string | null): string[] => {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(item => String(item).trim()).filter(Boolean);
  } catch { /* Older records may store comma-separated text. */ }
  return value.split(',').map(item => item.trim()).filter(Boolean);
};

async function readJson<T>(res: Response): Promise<T> {
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || 'The request could not be completed.');
  return json.data as T;
}

export const api = {
  getRooms: async (params?: Record<string, string>): Promise<Room[]> => {
    const queryParams = new URLSearchParams({ ...(params || {}), page: "1", per_page: "100" });
    const first = await readJson<{ rooms: Room[]; pagination?: { last_page?: number } }>(await fetch(`${API_BASE_URL}/api/rooms?${queryParams.toString()}`));
    const all = [...(first.rooms || [])];
    const lastPage = Math.max(1, Number(first.pagination?.last_page || 1));
    for (let page = 2; page <= lastPage; page += 1) {
      queryParams.set("page", String(page));
      const next = await readJson<{ rooms: Room[] }>(await fetch(`${API_BASE_URL}/api/rooms?${queryParams.toString()}`));
      all.push(...(next.rooms || []));
    }
    return all;
  },
  getRoom: async (id: string | number): Promise<Room> => {
    const res = await fetch(`${API_BASE_URL}/api/rooms/${id}`);
    return readJson<Room>(res);
  },
  getSiteSettings: async (): Promise<Record<string, string>> => {
    const res = await fetch(`${API_BASE_URL}/api/site-settings`);
    const data = await readJson<{ settings: Record<string, string> }>(res);
    return data.settings || {};
  },
  getCurrencySettings: async (): Promise<CurrencySettings> => {
    const data = await readJson<CurrencySettings>(await fetch(`${API_BASE_URL}/api/currency`));
    return data;
  },
  updateCurrencySettings: async (settings: { base_currency: string; enabled_currencies: string[]; custom_rates: Record<string, string | number> }): Promise<any> =>
    readJson(await authFetch('/api/currency', { method: 'PUT', body: JSON.stringify(settings) })),
  getAdminSiteSettings: async (): Promise<Record<string, string>> => {
    const data = await readJson<{ settings: Record<string, string> }>(await authFetch('/api/site-settings/admin'));
    return data.settings || {};
  },
  updateSiteSettings: async (settings: Record<string, string>): Promise<void> => {
    await readJson(await authFetch('/api/site-settings', { method: 'PUT', body: JSON.stringify(settings) }));
  },
  uploadMedia: async (file: File, kind: 'room' | 'home', roomId?: number): Promise<{ url: string; path: string }> => {
    const token = getToken('admin');
    if (!token) throw new Error('Your admin session has expired. Please sign in again.');
    const form = new FormData();
    form.append('file', file);
    form.append('kind', kind);
    if (roomId) form.append('room_id', String(roomId));
    const res = await fetch(`${SUPABASE_URL}/functions/v1/upload-hotel-media`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_PUBLISHABLE_KEY },
      body: form,
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Image upload failed.');
    return json as { url: string; path: string };
  },
  login: async (email: string, password: string, portal: 'admin' | 'customer' = 'customer'): Promise<{ token: string; user: User }> => {
    const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, portal }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || 'Login failed');
    return json.data;
  },
  startCustomerSession: async (): Promise<{ token: string; user: User }> => {
    const res = await authFetch('/api/auth/customer-session', { method: 'POST' }, 'admin');
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || 'Could not switch to customer mode.');
    return json.data;
  },
  requestAdminPasswordReset: async (email: string): Promise<string> => {
    const res = await fetch(`${API_BASE_URL}/api/auth/admin-forgot-password`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || 'Unable to request an administrator password reset.');
    return json.message || 'If an administrator account uses that email, a reset link will be sent shortly.';
  },
  resetAdminPassword: async (token: string, password: string): Promise<string> => {
    const res = await fetch(`${API_BASE_URL}/api/auth/admin-reset-password`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || 'This administrator reset link is invalid or has expired.');
    return json.message || 'Administrator password updated.';
  },
  requestPasswordReset: async (email: string): Promise<string> => {
    const res = await fetch(`${API_BASE_URL}/api/auth/forgot-password`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || 'Unable to request a password reset.');
    return json.message || 'If an active account uses that email, a reset link will be sent shortly.';
  },
  resetPassword: async (token: string, password: string): Promise<string> => {
    const res = await fetch(`${API_BASE_URL}/api/auth/reset-password`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || 'This reset link is invalid or has expired.');
    return json.message || 'Your password has been updated.';
  },
  register: async (name: string, email: string, password: string, phone?: string): Promise<{ token: string; user: User }> => {
    const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, email, password, phone: phone?.trim() || null }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || 'Registration failed');
    return json.data;
  },
  logout: async (portal: AuthPortal = getActivePortal()): Promise<void> => {
    try { await authFetch('/api/auth/logout', { method: 'POST' }, portal); } catch (_) { /* ignore */ }
    finally { clearToken(portal); }
  },
  getMe: async (portal: AuthPortal = getActivePortal()): Promise<User> => readJson<User>(await authFetch('/api/auth/me', {}, portal)),
  updateMyProfile: async (patch: { name: string; email: string; phone: string }): Promise<User> =>
    readJson<User>(await authFetch('/api/auth/profile', { method: 'PUT', body: JSON.stringify(patch) }, 'customer')),
  getUsers: async (): Promise<ManagedUser[]> => {
    const all: ManagedUser[] = [];
    let page = 1;
    let lastPage = 1;
    do {
      const query = new URLSearchParams({ page: String(page), per_page: "100" });
      const data = await readJson<{ users: ManagedUser[]; pagination?: { last_page?: number } }>(await authFetch(`/api/users?${query.toString()}`));
      all.push(...(data.users || []));
      lastPage = Math.max(1, Number(data.pagination?.last_page || 1));
      page += 1;
    } while (page <= lastPage);
    return all;
  },
  createAdmin: async (data: { name: string; email: string; password: string; admin_permissions: Record<string, boolean> }): Promise<ManagedUser> =>
    readJson<ManagedUser>(await authFetch('/api/users', { method: 'POST', body: JSON.stringify(data) })),
  updateUser: async (id: number, patch: Partial<Pick<ManagedUser, 'role' | 'status' | 'name' | 'phone'>> & { admin_permissions?: Record<string, boolean> }): Promise<ManagedUser> =>
    readJson<ManagedUser>(await authFetch(`/api/users/${id}`, { method: 'PUT', body: JSON.stringify(patch) })),
  getAvailableRooms: async (checkIn: string, checkOut: string, type = ''): Promise<Room[]> => {
    const params = new URLSearchParams({ check_in: checkIn, check_out: checkOut });
    if (type) params.set('type', type);
    const request = getActivePortal() === 'admin' ? authFetch(`/api/rooms/available?${params.toString()}`) : fetch(`${API_BASE_URL}/api/rooms/available?${params.toString()}`);
    const data = await readJson<{ rooms: Room[] }>(await request);
    return data.rooms || [];
  },
  getMyBookings: async (): Promise<Booking[]> => {
    const all: Booking[] = [];
    let page = 1;
    let lastPage = 1;
    do {
      const query = new URLSearchParams({ page: String(page), per_page: "100" });
      const data = await readJson<{ bookings: Booking[]; pagination?: { last_page?: number } }>(await authFetch(`/api/bookings?${query.toString()}`));
      all.push(...(data.bookings || []));
      lastPage = Math.max(1, Number(data.pagination?.last_page || 1));
      page += 1;
    } while (page <= lastPage);
    return all;
  },
  createBooking: async (data: { room_id: number; check_in: string; check_out: string; guests: number; special_requests?: string; payment_mode?: 'demo_success' | 'demo_fail' }): Promise<{ booking: Booking; payment: { amount: string; currency: string; method: string; status: string; transaction_ref: string; is_demo: boolean }; receipt: { reference: string; amount: string; currency: string } }> =>
    readJson(await authFetch('/api/bookings/checkout', { method: 'POST', body: JSON.stringify(data) })),
  updateBooking: async (id: number, patch: Partial<Pick<Booking, 'status' | 'notes' | 'check_out'>> & { payment_mode?: 'demo_success' | 'demo_fail'; room_id?: number }): Promise<any> => {
    return readJson(await authFetch(`/api/bookings/${id}`, { method: 'PUT', body: JSON.stringify(patch) }));
  },
  cancelBooking: async (id: number): Promise<void> => api.updateBooking(id, { status: 'cancelled' }),
  sendBookingOffer: async (id: number, offer_type: 'alternative_room' | 'refund', offered_room_id?: number): Promise<any> =>
    readJson(await authFetch(`/api/bookings/${id}/offer`, { method: 'POST', body: JSON.stringify({ offer_type, offered_room_id }) })),
  createRoom: async (data: Partial<Room>): Promise<Room> =>
    readJson<Room>(await authFetch('/api/rooms', { method: 'POST', body: JSON.stringify(data) })),
  updateRoom: async (id: number, data: Partial<Room>): Promise<Room> =>
    readJson<Room>(await authFetch(`/api/rooms/${id}`, { method: 'PUT', body: JSON.stringify(data) })),
};
