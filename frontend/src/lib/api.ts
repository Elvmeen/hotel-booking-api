export const API_BASE_URL = import.meta.env.VITE_API_URL || '';

const TOKEN_KEY = 'hotel_token';

export const getToken = (): string | null => {
  return localStorage.getItem(TOKEN_KEY);
};

export const setToken = (token: string): void => {
  localStorage.setItem(TOKEN_KEY, token);
};

export const clearToken = (): void => {
  localStorage.removeItem(TOKEN_KEY);
};

export const authFetch = async (path: string, options: RequestInit = {}): Promise<Response> => {
  const token = getToken();
  const headers = new Headers(options.headers || {});

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  headers.set('Content-Type', 'application/json');

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    clearToken();
  }

  return response;
};

export interface Room {
  id: number;
  room_number: string;
  type: string;
  floor: number;
  capacity: number;
  price_per_night: string;
  description: string;
  amenities: string;
  image_url: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface Booking {
  id: number;
  booking_reference: string;
  user_id: number;
  room_id: number;
  check_in: string;
  check_out: string;
  nights: number;
  guests: number;
  total_price: string;
  status: 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled';
  special_requests: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  guest_name: string;
  guest_email: string;
  room_number: string;
  room_type: string;
  price_per_night: string;
}

const roomImageFallbacks: Record<string, string> = {
  'standard room': 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=900&q=80',
  'deluxe room': 'https://images.unsplash.com/photo-1566665797739-1674de7a421a?w=900&q=80',
  suite: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=900&q=80',
  'family room': 'https://images.unsplash.com/photo-1618773928121-c32242e63f39?w=900&q=80',
  'executive suite': 'https://images.unsplash.com/photo-1629140727571-9b5c6f6267b4?w=900&q=80',
};

export const getRoomImage = (room: Pick<Room, 'type' | 'image_url'>): string => {
  const image = room.image_url?.trim();
  if (image && (image.startsWith('http://') || image.startsWith('https://') || image.startsWith('/'))) return image;
  return roomImageFallbacks[room.type.trim().toLowerCase()] ||
    'https://images.unsplash.com/photo-1571003123894-1f0594d2b5d9?w=900&q=80';
};

export const getRoomAmenities = (value?: string | null): string[] => {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(item => String(item).trim()).filter(Boolean);
  } catch {
    // Older room records may store amenities as comma-separated text.
  }
  return value.split(',').map(item => item.trim()).filter(Boolean);
};

export const api = {
  getRooms: async (params?: Record<string, string>): Promise<Room[]> => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    const res = await fetch(`${API_BASE_URL}/api/rooms${query}`);
    if (!res.ok) throw new Error('Failed to fetch rooms');
    const json = await res.json();
    return json.data?.rooms || [];
  },

  getRoom: async (id: string | number): Promise<Room> => {
    const res = await fetch(`${API_BASE_URL}/api/rooms/${id}`);
    if (!res.ok) throw new Error('Failed to fetch room');
    const json = await res.json();
    return json.data;
  },

  login: async (email: string, password: string): Promise<{ token: string; user: User }> => {
    const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || 'Login failed');
    return json.data;
  },

  requestPasswordReset: async (email: string): Promise<string> => {
    const res = await fetch(`${API_BASE_URL}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || 'Unable to request a password reset.');
    return json.message || 'If an active account uses that email, a reset link will be sent shortly.';
  },

  resetPassword: async (token: string, password: string): Promise<string> => {
    const res = await fetch(`${API_BASE_URL}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || 'This reset link is invalid or has expired.');
    return json.message || 'Your password has been updated.';
  },

  register: async (name: string, email: string, password: string): Promise<{ token: string; user: User }> => {
    const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || 'Registration failed');
    return json.data;
  },

  logout: async (): Promise<void> => {
    try {
      await authFetch('/api/auth/logout', { method: 'POST' });
    } catch (_) {
      // ignore
    } finally {
      clearToken();
    }
  },

  getMe: async (): Promise<User> => {
    const res = await authFetch('/api/auth/me');
    if (!res.ok) throw new Error('Failed to get user');
    const json = await res.json();
    return json.data;
  },

  getMyBookings: async (): Promise<Booking[]> => {
    const res = await authFetch('/api/bookings');
    if (!res.ok) throw new Error('Failed to fetch bookings');
    const json = await res.json();
    return json.data?.bookings || [];
  },

  createBooking: async (data: {
    room_id: number;
    check_in: string;
    check_out: string;
    guests: number;
    special_requests?: string;
  }): Promise<Booking> => {
    const res = await authFetch('/api/bookings', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || 'Failed to create booking');
    return json.data;
  },

  cancelBooking: async (id: number): Promise<void> => {
    const res = await authFetch(`/api/bookings/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: 'cancelled' }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || 'Failed to cancel booking');
  }
};
