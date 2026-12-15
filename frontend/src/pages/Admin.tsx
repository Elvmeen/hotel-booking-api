// @ts-nocheck
import { useEffect, useMemo, useState, type ElementType } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { addDays, format } from "date-fns";
import {
  BedDouble, CalendarRange, DollarSign, Search, LogOut, Home, ImagePlus,
  Upload, Pencil, Plus, ExternalLink, ShieldCheck, RefreshCw, Users, Camera, Hotel, ChevronDown, Minus
} from "lucide-react";
import { api, Booking, Room, getRoomImage, getRoomImages, CURRENCY_OPTIONS, formatHotelPrice } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const DEFAULT_HERO = "https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=1920&q=80";
type RoomDraft = { room_number: string; type: string; floor: string; capacity: string; price_per_night: string; description: string; amenities: string; status: string };
const emptyDraft: RoomDraft = { room_number: "", type: "Standard Room", floor: "1", capacity: "2", price_per_night: "", description: "", amenities: "WiFi, TV, Air Conditioning", status: "available" };

function getSavedRoomImages(room: Pick<Room, "image_url" | "images">): string[] {
  const candidates: string[] = [];
  if (Array.isArray(room.images)) candidates.push(...room.images.map(String));
  else if (room.images) {
    try {
      const parsed = JSON.parse(room.images);
      if (Array.isArray(parsed)) candidates.push(...parsed.map(String));
    } catch { /* Ignore malformed legacy gallery data. */ }
  }
  if (room.image_url) candidates.unshift(room.image_url);
  return [...new Set(candidates.map(value => value.trim()).filter(value => /^https:\/\//i.test(value) || value.startsWith("/")))].slice(0, 10);
}

function StatCard({ icon: Icon, label, value, note }: { icon: ElementType; label: string; value: string | number; note: string }) {
  return <Card className="border-border/60 shadow-sm"><CardContent className="p-5 flex items-center gap-4">
    <div className="h-11 w-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center"><Icon className="h-5 w-5" /></div>
    <div className="min-w-0"><p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground font-semibold">{label}</p>
      <p className="text-2xl font-serif font-bold text-primary">{value}</p><p className="text-xs text-muted-foreground">{note}</p></div>
  </CardContent></Card>;
}
function StatusPill({ status }: { status: string }) {
  const style: Record<string, string> = {
    pending: "bg-amber-50 text-amber-800 border-amber-200",
    confirmed: "bg-emerald-50 text-emerald-800 border-emerald-200",
    checked_in: "bg-blue-50 text-blue-800 border-blue-200",
    checked_out: "bg-slate-100 text-slate-700 border-slate-200",
    completed: "bg-indigo-50 text-indigo-800 border-indigo-200",
    cancelled: "bg-rose-50 text-rose-800 border-rose-200",
  };
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${style[status] || style.pending}`}>{status.replace("_", " ")}</span>;
}

export default function Admin() {
  const { user, isAuthenticated, isLoading: authLoading, logout } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [userSearch, setUserSearch] = useState("");
  const [roomSearch, setRoomSearch] = useState("");
  const [inventoryCheckIn, setInventoryCheckIn] = useState(format(new Date(), "yyyy-MM-dd"));
  const [inventoryCheckOut, setInventoryCheckOut] = useState(format(addDays(new Date(), 1), "yyyy-MM-dd"));
  const [adminEditorOpen, setAdminEditorOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<any>(null);
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminPermissions, setAdminPermissions] = useState<Record<string, boolean>>({ "bookings.view": true });
  const [activeTab, setActiveTab] = useState("bookings");
  const [roomEditorOpen, setRoomEditorOpen] = useState(false);
  const [bulkRoomMode, setBulkRoomMode] = useState(false);
  const [bulkRoomNumbers, setBulkRoomNumbers] = useState("");
  const [bulkRoomQuantity, setBulkRoomQuantity] = useState("5");
  const [bulkRoomStartNumber, setBulkRoomStartNumber] = useState("101");
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [draft, setDraft] = useState<RoomDraft>(emptyDraft);
  const [roomImages, setRoomImages] = useState<File[]>([]);
  const [currentRoomImages, setCurrentRoomImages] = useState<string[]>([]);
  const [replaceRoomGallery, setReplaceRoomGallery] = useState(false);
  const [heroImages, setHeroImages] = useState<File[]>([]);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [notificationEmail, setNotificationEmail] = useState("");
  const [publicContactEmail, setPublicContactEmail] = useState("");
  const [publicContactPhone, setPublicContactPhone] = useState("");
  const [publicContactAddress, setPublicContactAddress] = useState("");
  const [publicContactLatitude, setPublicContactLatitude] = useState("");
  const [publicContactLongitude, setPublicContactLongitude] = useState("");
  const [availabilityMode, setAvailabilityMode] = useState("standard");
  const [offerRoomSelections, setOfferRoomSelections] = useState<Record<number, string>>({});
  const [baseCurrency, setBaseCurrency] = useState("NGN");
  const [enabledCurrencies, setEnabledCurrencies] = useState<string[]>(["NGN", "USD", "GBP", "EUR"]);
  const [customCurrencyRates, setCustomCurrencyRates] = useState<Record<string, string>>({});
  const [savingHero, setSavingHero] = useState(false);
  const [bookingStatusOpen, setBookingStatusOpen] = useState(false);
  const [revenueOverviewOpen, setRevenueOverviewOpen] = useState(false);
  const [recentBookingsOpen, setRecentBookingsOpen] = useState(false);
  const [checkoutDropdownOpen, setCheckoutDropdownOpen] = useState(false);

  const bookingsQuery = useQuery({ queryKey: ["admin-bookings"], queryFn: api.getMyBookings, enabled: isAuthenticated });
  const roomsQuery = useQuery({ queryKey: ["admin-rooms"], queryFn: () => api.getRooms({ per_page: "100" }), enabled: isAuthenticated });
  const settingsQuery = useQuery({ queryKey: ["admin-site-settings"], queryFn: api.getAdminSiteSettings, enabled: isAuthenticated });
  const currencyQuery = useQuery({ queryKey: ["currency-settings"], queryFn: api.getCurrencySettings, enabled: isAuthenticated });
  const usersQuery = useQuery({ queryKey: ["admin-users"], queryFn: () => api.getUsers(), enabled: isAuthenticated });
  const availabilityQuery = useQuery({ queryKey: ["admin-room-availability", inventoryCheckIn, inventoryCheckOut], queryFn: () => api.getAvailableRooms(inventoryCheckIn, inventoryCheckOut), enabled: isAuthenticated && Boolean(inventoryCheckIn && inventoryCheckOut && inventoryCheckOut > inventoryCheckIn) ,
    refetchInterval: 30000
  });

  const bookings = bookingsQuery.data || [];
  const todayForCheckout = format(new Date(), "yyyy-MM-dd");
  const upcomingCheckouts = bookings.filter(b => ["confirmed", "checked_in"].includes(String(b.status).toLowerCase()) && String(b.check_in || "").slice(0,10) <= todayForCheckout && String(b.check_out || "").slice(0,10) >= todayForCheckout).sort((a,b) => String(a.check_out).localeCompare(String(b.check_out)));
  const rooms = roomsQuery.data || [];
  const users = usersQuery.data || [];
  const filteredRoomsList = rooms.filter(room => !roomSearch || [room.room_number, room.type, room.floor].some(value => String(value || "").toLowerCase().includes(roomSearch.toLowerCase())));
  const currentAdminPermissions = (() => { const value = user?.admin_permissions; if (typeof value === "string") { try { return JSON.parse(value); } catch { return {}; } } return value || {}; })();
  const canManageUsers = Boolean(currentAdminPermissions.full_access || currentAdminPermissions["users.manage"]);
  const canViewBookings = Boolean(currentAdminPermissions.full_access || currentAdminPermissions["bookings.view"] || currentAdminPermissions["bookings.manage"]);
  const canManageBookings = Boolean(currentAdminPermissions.full_access || currentAdminPermissions["bookings.manage"]);
  const canManageRooms = Boolean(currentAdminPermissions.full_access || currentAdminPermissions["rooms.manage"]);
  const canViewUsers = Boolean(currentAdminPermissions.full_access || currentAdminPermissions["users.view"] || currentAdminPermissions["users.manage"]);
  const canManageSite = Boolean(currentAdminPermissions.full_access || currentAdminPermissions["site.manage"]);
  const availableTabs = [canViewBookings && "bookings", canManageRooms && "rooms", canViewUsers && "users", canManageSite && "media", canManageSite && "currency"].filter(Boolean);
  useEffect(() => { if (!availableTabs.includes(activeTab)) setActiveTab(availableTabs[0] || ""); }, [activeTab, availableTabs.join("|")]);
  const availableForDates = availabilityQuery.data || [];
  const filteredUsers = users.filter(u => !userSearch || [u.name, u.email, u.phone].some(v => String(v || "").toLowerCase().includes(userSearch.toLowerCase())));
  const inventoryByType = rooms.reduce((acc: Record<string, { total: number; available: number; booked: number; unavailable: number }>, room) => { if (String(room.status).toLowerCase() === "inactive") return acc; const key = room.type || "Uncategorised"; if (!acc[key]) acc[key] = { total: 0, available: 0, booked: 0, unavailable: 0 }; acc[key].total += 1; return acc; }, {});
  if (inventoryCheckIn && inventoryCheckOut && inventoryCheckOut > inventoryCheckIn && !availabilityQuery.isError) { const availableIds = new Set(availableForDates.map(room => String(room.id))); rooms.forEach(room => { if (String(room.status).toLowerCase() === "inactive") return; const stats = inventoryByType[room.type || "Uncategorised"]; if (!stats) return; if (availableIds.has(String(room.id))) stats.available += 1; else if (String(room.status).toLowerCase() === "maintenance") stats.unavailable += 1; }); Object.values(inventoryByType).forEach(stats => { stats.booked = Math.max(0, stats.total - stats.available - stats.unavailable); }); }
  const heroGallery = (() => { try { const parsed = JSON.parse(settingsQuery.data?.home_hero_images || "[]"); if (Array.isArray(parsed) && parsed.length) return parsed.filter((value: unknown) => typeof value === "string"); } catch { /* Use the legacy single-image setting. */ } return settingsQuery.data?.home_hero_image ? [settingsQuery.data.home_hero_image] : [DEFAULT_HERO]; })();
  const heroCurrent = heroGallery[0] || DEFAULT_HERO;
  useEffect(() => { if (settingsQuery.data) { setNotificationsEnabled(settingsQuery.data.admin_email_notifications !== "false"); setNotificationEmail(settingsQuery.data.admin_notification_email || ""); setPublicContactEmail(settingsQuery.data.public_contact_email || ""); setPublicContactPhone(settingsQuery.data.public_contact_phone || ""); setPublicContactAddress(settingsQuery.data.public_contact_address || ""); setPublicContactLatitude(settingsQuery.data.public_contact_latitude || ""); setPublicContactLongitude(settingsQuery.data.public_contact_longitude || ""); setAvailabilityMode(settingsQuery.data.availability_mode || "standard"); } }, [settingsQuery.data]);
  useEffect(() => { if (currencyQuery.data) { setBaseCurrency(currencyQuery.data.base_currency || "NGN"); setEnabledCurrencies(currencyQuery.data.enabled_currencies || [currencyQuery.data.base_currency || "NGN"]); setCustomCurrencyRates(Object.fromEntries(Object.entries(currencyQuery.data.custom_rates || {}).map(([key, value]) => [key, String(value)]))); } }, [currencyQuery.data]);
  const baseCurrencyCode = currencyQuery.data?.base_currency || "USD";
  const bookingValueInBase = (booking: any) => {
    const code = String(booking.currency_code || "USD").toUpperCase();
    const rate = code === baseCurrencyCode ? 1 : Number(currencyQuery.data?.rates?.[code] || 0);
    return rate > 0 ? Number(booking.total_price || 0) / rate : 0;
  };
  const totalRevenue = bookings.filter(b => b.status !== "cancelled").reduce((sum, b) => sum + bookingValueInBase(b), 0);
  const pendingCount = bookings.filter(b => b.status === "pending").length;
  const availableCount = availabilityQuery.data ? availabilityQuery.data.length : rooms.filter(r => r.status === "available" || r.status === "active").length;
  const todayKey = format(new Date(), "yyyy-MM-dd");
  const monthKey = todayKey.slice(0, 7);
  const yearKey = todayKey.slice(0, 4);
  const confirmedBookings = bookings.filter(b => b.status === "confirmed");
  const revenueToday = confirmedBookings.filter(b => String(b.check_in).slice(0, 10) === todayKey).reduce((sum, b) => sum + bookingValueInBase(b), 0);
  const revenueMonth = confirmedBookings.filter(b => String(b.check_in).slice(0, 7) === monthKey).reduce((sum, b) => sum + bookingValueInBase(b), 0);
  const revenueYear = confirmedBookings.filter(b => String(b.check_in).slice(0, 4) === yearKey).reduce((sum, b) => sum + bookingValueInBase(b), 0);
  const bookingsCreatedToday = bookings.filter(b => String(b.created_at || "").slice(0, 10) === todayKey).length;
  const statusCounts = ["pending", "confirmed", "cancelled", "checked_in", "checked_out", "completed"].map(status => ({ status, count: bookings.filter(b => b.status === status).length }));
  const recentBookings = [...bookings].sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()).slice(0, 10);
  const filteredBookings = useMemo(() => bookings.filter(b => {
    const q = search.toLowerCase();
    const matchesText = !q || [b.booking_reference, b.guest_name, b.guest_email, b.room_number].some(v => String(v || "").toLowerCase().includes(q));
    return matchesText && (statusFilter === "all" || b.status === statusFilter);
  }), [bookings, search, statusFilter]);

  const adminAccountMutation = useMutation({ mutationFn: () => editingAdmin ? api.updateUser(editingAdmin.id, { admin_permissions: adminPermissions }) : api.createAdmin({ name: adminName, email: adminEmail, password: adminPassword, admin_permissions: adminPermissions }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["admin-users"] }); setAdminEditorOpen(false); setEditingAdmin(null); setAdminName(""); setAdminEmail(""); setAdminPassword(""); toast({ title: editingAdmin ? "Administrator permissions updated" : "Administrator created" }); }, onError: (error: any) => toast({ variant: "destructive", title: "Could not save administrator", description: error.message }) });
  const openCreateAdmin = () => { setEditingAdmin(null); setAdminName(""); setAdminEmail(""); setAdminPassword(""); setAdminPermissions({ "bookings.view": true }); setAdminEditorOpen(true); };
  const openEditAdminPermissions = (admin: any) => { let permissions = admin.admin_permissions || {}; if (typeof permissions === "string") { try { permissions = JSON.parse(permissions); } catch { permissions = {}; } } setEditingAdmin(admin); setAdminName(admin.name); setAdminEmail(admin.email); setAdminPassword(""); setAdminPermissions(permissions); setAdminEditorOpen(true); };

  const userMutation = useMutation({ mutationFn: ({ id, patch }: { id: number; patch: { role?: string; status?: string } }) => api.updateUser(id, patch), onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["admin-users"] }); toast({ title: "User account updated" }); }, onError: (error: any) => toast({ variant: "destructive", title: "Could not update user", description: error.message }) });

  const bookingMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: Booking["status"] }) => api.updateBooking(id, { status }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["admin-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["admin-room-availability"] }); toast({ title: "Reservation updated" }); },
    onError: (error: any) => toast({ variant: "destructive", title: "Could not update reservation", description: error.message }),
  });

  const allocationMutation = useMutation({
    mutationFn: ({ id, room_id }: { id: number; room_id: number }) => api.updateBooking(id, { room_id }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["admin-bookings"] }); queryClient.invalidateQueries({ queryKey: ["admin-room-availability"] }); toast({ title: "Room allocated", description: "The booking is assigned to the selected physical room. You can now confirm it." }); },
    onError: (error: any) => toast({ variant: "destructive", title: "Room allocation failed", description: error.message }),
  });
  const offerMutation = useMutation({
    mutationFn: ({ id, type, roomId }: { id: number; type: "alternative_room" | "refund"; roomId?: number }) => api.sendBookingOffer(id, type, roomId),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["admin-bookings"] }); toast({ title: "Approved suggestion sent", description: "The guest has been emailed." }); },
    onError: (error: any) => toast({ variant: "destructive", title: "Offer email failed", description: error.message }),
  });

  const saveRoomMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        room_number: draft.room_number.trim(), type: draft.type.trim(), floor: Number(draft.floor),
        capacity: Number(draft.capacity), price_per_night: draft.price_per_night.trim(),
        description: draft.description.trim(), amenities: draft.amenities.trim(), status: draft.status,
      };
      if (!editingRoom && bulkRoomMode) {
        const quantity = Number(bulkRoomQuantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new Error("Enter a quantity from 1 to 100.");
        const match = bulkRoomStartNumber.trim().match(/^(.*?)(\d+)$/);
        if (!match) throw new Error("The starting room number must end with a number, for example 101 or A101.");
        const prefix = match[1];
        const firstNumber = Number(match[2]);
        const width = match[2].length;
        const numbers = Array.from({ length: quantity }, (_, index) => prefix + String(firstNumber + index).padStart(width, "0"));
        const existingNumbers = new Set(rooms.map(room => String(room.room_number)));
        const duplicates = numbers.filter(number => existingNumbers.has(number));
        if (duplicates.length) throw new Error("These room numbers already exist: " + duplicates.join(", "));
        const created: Room[] = [];
        for (const roomNumber of numbers) created.push(await api.createRoom({ ...payload, room_number: roomNumber }));
        if (roomImages.length) {
          if (roomImages.length > 10) throw new Error("A shared room gallery can contain no more than 10 photographs.");
          const uploaded = [];
          for (const file of roomImages) uploaded.push(await api.uploadMedia(file, "room", created[0].id));
          const urls = uploaded.map(item => item.url);
          for (const room of created) await api.updateRoom(room.id, { image_url: urls[0] || "", images: urls });
        }
        return { createdCount: created.length };
      }
      let saved: Room;
      if (editingRoom) saved = await api.updateRoom(editingRoom.id, payload);
      else saved = await api.createRoom(payload);
      const galleryChanged = Boolean(editingRoom && (
        replaceRoomGallery ||
        JSON.stringify(currentRoomImages) !== JSON.stringify(getSavedRoomImages(editingRoom))
      ));
      if (roomImages.length || galleryChanged) {
        const uploaded = [];
        for (const file of roomImages) uploaded.push(await api.uploadMedia(file, "room", saved.id));
        const newUrls = uploaded.map(item => item.url);
        const existingUrls = editingRoom && !replaceRoomGallery ? currentRoomImages : [];
        const urls = [...existingUrls, ...newUrls];
        if (urls.length > 10) throw new Error("A room can have no more than 10 photographs. Replace the gallery or choose fewer images.");
        saved = await api.updateRoom(saved.id, { image_url: urls[0] || "", images: urls });
      }
      return { createdCount: 1 };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-rooms"] });
      queryClient.invalidateQueries({ queryKey: ["rooms"] });
      setRoomEditorOpen(false); setRoomImages([]); setCurrentRoomImages([]); setReplaceRoomGallery(false); setEditingRoom(null); setDraft(emptyDraft); setBulkRoomMode(false); setBulkRoomNumbers(""); setBulkRoomQuantity("5"); setBulkRoomStartNumber("101");
      toast({ title: result.createdCount > 1 ? result.createdCount + " rooms created" : "Room saved", description: result.createdCount > 1 ? "The new physical rooms were added under the selected room category." : "Room details and images have been updated." });
    },
    onError: (error: any) => { queryClient.invalidateQueries({ queryKey: ["admin-rooms"] }); queryClient.invalidateQueries({ queryKey: ["rooms"] }); toast({ variant: "destructive", title: "Room could not be saved", description: error.message }); },
  });

  const adjustRoomUnitsMutation = useMutation({
    mutationFn: async ({ type, delta }: { type: string; delta: 1 | -1 }) => {
      const categoryRooms = rooms.filter(room => room.type === type && String(room.status).toLowerCase() !== "inactive");
      if (delta === 1) {
        const template = categoryRooms[0];
        if (!template) throw new Error("Add the first room for this category from Room inventory.");
        const parsed = categoryRooms.map(room => ({ room, match: String(room.room_number).match(/^(.*?)(\d+)$/) })).filter(item => item.match);
        if (!parsed.length) throw new Error("Could not generate a room number. Add this unit from Room inventory instead.");
        const prefix = parsed[0].match![1];
        const samePrefix = parsed.filter(item => item.match![1] === prefix);
        const width = samePrefix[0].match![2].length;
        const nextNumber = Math.max(...samePrefix.map(item => Number(item.match![2]))) + 1;
        const roomNumber = prefix + String(nextNumber).padStart(width, "0");
        if (rooms.some(room => String(room.room_number) === roomNumber)) throw new Error("The next room number already exists. Add this unit from Room inventory and choose a different number.");
        return api.createRoom({ room_number: roomNumber, type: template.type, floor: template.floor, capacity: template.capacity, price_per_night: template.price_per_night, description: template.description, amenities: template.amenities, status: "available", image_url: template.image_url, images: template.images });
      }
      const candidates = categoryRooms.filter(room => !bookings.some(b => String(b.room_id) === String(room.id) && ["pending", "confirmed", "checked_in"].includes(String(b.status).toLowerCase())));
      if (!candidates.length) throw new Error("Every room in this category has a reservation. You cannot reduce the units until a room has no active or upcoming booking.");
      const selected = candidates.sort((a,b) => String(b.room_number).localeCompare(String(a.room_number), undefined, { numeric: true }))[0];
      return api.updateRoom(selected.id, { status: "inactive" });
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["admin-rooms"] });
      queryClient.invalidateQueries({ queryKey: ["rooms"] });
      queryClient.invalidateQueries({ queryKey: ["admin-room-availability"] });
      toast({ title: variables.delta > 0 ? "Room unit added" : "Room unit removed from active inventory", description: variables.delta > 0 ? "A new physical room number was created in this category." : "The selected unbooked room was marked inactive. Its history remains preserved." });
    },
    onError: (error: any) => toast({ variant: "destructive", title: "Could not adjust room units", description: error.message }),
  });

  const openNewRoom = () => { setEditingRoom(null); setDraft(emptyDraft); setRoomImages([]); setCurrentRoomImages([]); setReplaceRoomGallery(false); setBulkRoomMode(false); setBulkRoomNumbers(""); setBulkRoomQuantity("5"); setBulkRoomStartNumber("101"); setRoomEditorOpen(true); };
  const openEditRoom = (room: Room) => {
    setEditingRoom(room);
    setDraft({ room_number: room.room_number, type: room.type, floor: String(room.floor), capacity: String(room.capacity),
      price_per_night: String(room.price_per_night), description: room.description || "", amenities: room.amenities || "", status: room.status });
    setRoomImages([]); setCurrentRoomImages(getSavedRoomImages(room)); setReplaceRoomGallery(false); setBulkRoomMode(false); setBulkRoomNumbers(""); setBulkRoomQuantity("5"); setBulkRoomStartNumber(room.room_number); setRoomEditorOpen(true);
  };

  const saveHero = async () => {
    if (!heroImages.length) { toast({ title: "Choose images first", description: "Select up to five homepage photographs." }); return; }
    if (heroImages.length > 5) { toast({ variant: "destructive", title: "Too many images", description: "The homepage gallery supports up to five images." }); return; }
    setSavingHero(true);
    try {
      const uploaded = [];
      for (const file of heroImages) uploaded.push(await api.uploadMedia(file, "home"));
      const urls = uploaded.map(item => item.url);
      await api.updateSiteSettings({ home_hero_images: JSON.stringify(urls), home_hero_image: urls[0] || "" });
      await queryClient.invalidateQueries({ queryKey: ["admin-site-settings"] });
      await queryClient.invalidateQueries({ queryKey: ["site-settings"] });
      setHeroImages([]);
      toast({ title: "Homepage gallery updated", description: urls.length + " photographs will rotate on the homepage." });
    } catch (error: any) {
      toast({ variant: "destructive", title: "Image upload failed", description: error.message });
    } finally { setSavingHero(false); }
  };

  const resetHero = async () => {
    setSavingHero(true);
    try {
      await api.updateSiteSettings({ home_hero_image: "", home_hero_images: "[]" });
      await queryClient.invalidateQueries({ queryKey: ["admin-site-settings"] });
      await queryClient.invalidateQueries({ queryKey: ["site-settings"] });
      setHeroImages([]);
      toast({ title: "Homepage image reset", description: "The website is now using its built-in default hotel image." });
    } catch (error: any) {
      toast({ variant: "destructive", title: "Could not reset homepage image", description: error.message });
    } finally { setSavingHero(false); }
  };

  const saveNotificationSettings = async () => {
    setSavingHero(true);
    try {
      await api.updateSiteSettings({ admin_email_notifications: notificationsEnabled ? "true" : "false", admin_notification_email: notificationEmail.trim() });
      await queryClient.invalidateQueries({ queryKey: ["admin-site-settings"] });
      await queryClient.invalidateQueries({ queryKey: ["site-settings"] });
      toast({ title: "Notification settings saved", description: notificationsEnabled ? "New booking alerts are enabled." : "New booking email alerts are disabled." });
    } catch (error: any) {
      toast({ variant: "destructive", title: "Could not save notification settings", description: error.message });
    } finally { setSavingHero(false); }
  };

  const savePublicContact = async () => {
    setSavingHero(true);
    try {
      await api.updateSiteSettings({
        public_contact_email: publicContactEmail.trim(),
        public_contact_phone: publicContactPhone.trim(),
        public_contact_address: publicContactAddress.trim(),
        public_contact_latitude: publicContactLatitude.trim(),
        public_contact_longitude: publicContactLongitude.trim()
      });
      await queryClient.invalidateQueries({ queryKey: ["admin-site-settings"] });
      await queryClient.invalidateQueries({ queryKey: ["site-settings"] });
      toast({ title: "Public contact details saved", description: "The Contact Us page now uses these details." });
    } catch (error: any) {
      toast({ variant: "destructive", title: "Could not save contact details", description: error.message });
    } finally { setSavingHero(false); }
  };

  const saveAvailabilityMode = async () => {
    setSavingHero(true);
    try {
      await api.updateSiteSettings({ availability_mode: availabilityMode });
      await queryClient.invalidateQueries({ queryKey: ["admin-site-settings"] });
      await queryClient.invalidateQueries({ queryKey: ["site-settings"] });
      toast({ title: "Availability privacy mode saved", description: availabilityMode === "standard" ? "Normal availability checks are active." : availabilityMode === "semi_safe" ? "Exact availability counts are hidden. Unavailable requests will be sent for administrator review." : "Availability is hidden and all new requests require administrator allocation and confirmation." });
    } catch (error: any) { toast({ variant: "destructive", title: "Could not save availability mode", description: error.message }); }
    finally { setSavingHero(false); }
  };

  const saveCurrencySettings = async () => {
    setSavingHero(true);
    try {
      const enabled = Array.from(new Set([...enabledCurrencies, baseCurrency]));
      const customRates = Object.fromEntries(Object.entries(customCurrencyRates).filter(([code, value]) => enabled.includes(code) && code !== baseCurrency && value.trim() !== ""));
      const result = await api.updateCurrencySettings({ base_currency: baseCurrency, enabled_currencies: enabled, custom_rates: customRates });
      await queryClient.invalidateQueries({ queryKey: ["currency-settings"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-rooms"] });
      await queryClient.invalidateQueries({ queryKey: ["rooms"] });
      toast({ title: "Currency settings saved", description: result.previous_base_currency !== result.base_currency ? "Room catalogue prices were converted to " + result.base_currency + ". Existing bookings and payments were preserved." : "The display currencies and exchange-rate preferences were updated." });
    } catch (error: any) {
      toast({ variant: "destructive", title: "Currency settings could not be saved", description: error.message });
    } finally { setSavingHero(false); }
  };

  if (!authLoading && !isAuthenticated) { setLocation("/admin/login"); return null; }
  if (!authLoading && user && (user.role !== "admin" || user.portal === "customer")) return <div className="min-h-[70vh] flex flex-col items-center justify-center text-center px-4">
    <ShieldCheck className="h-14 w-14 text-muted-foreground/30 mb-4" /><h2 className="font-serif text-3xl font-bold text-primary mb-2">Access restricted</h2>
    <p className="text-muted-foreground mb-6">This area is reserved for hotel administrators.</p><Button onClick={() => setLocation("/dashboard")}>Go to my bookings</Button>
  </div>;
  if (authLoading) return <div className="container mx-auto px-4 py-12 space-y-4">{Array(4).fill(0).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}</div>;

  return <div className="min-h-screen bg-[#f7f6f2]">
    <div className="bg-[#14243a] text-white">
      <div className="container mx-auto px-4 py-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3"><div className="h-11 w-11 rounded-xl bg-white/10 flex items-center justify-center"><Hotel className="h-5 w-5" /></div>
          <div><p className="font-serif text-xl font-bold tracking-wide">Grand Palais</p><p className="text-[10px] uppercase tracking-[0.24em] text-white/55">Hotel management</p></div>
        </div>
        <div className="flex items-center gap-2"><Button variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white" onClick={() => setLocation("/")}><Home className="h-4 w-4 mr-2" /> View website <ExternalLink className="h-3 w-3 ml-1" /></Button>
          <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white" onClick={() => logout().then(() => setLocation("/"))}><LogOut className="h-4 w-4 mr-2" /> Sign out</Button></div>
      </div>
    </div>
    <div className="container mx-auto px-4 py-9 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm text-muted-foreground">Welcome back, {user?.name || "Administrator"}</p>
        <h1 className="font-serif text-3xl md:text-4xl font-bold text-primary mt-1">Management overview</h1>
        <p className="text-sm text-muted-foreground mt-2">Reservations, room inventory and website photography in one place.</p></div>
        <Button variant="outline" onClick={() => { queryClient.invalidateQueries(); }}><RefreshCw className="h-4 w-4 mr-2" /> Refresh data</Button></div>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 md:gap-5">
        <StatCard icon={DollarSign} label="Revenue booked" value={formatHotelPrice(totalRevenue, baseCurrencyCode, baseCurrencyCode, {})} note="Excluding cancelled reservations" />
        <StatCard icon={CalendarRange} label="Reservations" value={bookings.length} note={`${pendingCount} awaiting review`} />
        <StatCard icon={BedDouble} label="Total rooms" value={rooms.length} note={`${availableCount} currently available`} />
        <StatCard icon={Users} label="Registered users" value={usersQuery.isError ? "—" : users.length} note="All registered accounts" />
      </div>

      {canViewBookings && <div className="grid lg:grid-cols-2 gap-3 md:gap-5 mt-5">
        <Card className="border-border/60 shadow-sm"><CardHeader className="pb-3"><button type="button" className="flex w-full items-center justify-between gap-3 text-left" onClick={()=>setBookingStatusOpen(v=>!v)} aria-expanded={bookingStatusOpen}><span><CardTitle className="font-serif text-lg text-primary">Booking status</CardTitle><span className="block text-xs text-muted-foreground mt-1">{bookings.length} total reservations, {bookingsCreatedToday} created today.</span></span><ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${bookingStatusOpen?"rotate-180":""}`} /></button></CardHeader>{bookingStatusOpen && <CardContent className="grid grid-cols-2 sm:grid-cols-3 gap-3">{statusCounts.map(item=><div key={item.status} className="rounded-xl bg-muted/40 p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">{item.status.replace("_"," ")}</p><p className="text-2xl font-semibold text-primary mt-1 tabular-nums">{item.count}</p></div>)}</CardContent>}</Card>
        <Card className="border-border/60 shadow-sm"><CardHeader className="pb-3"><button type="button" className="flex w-full items-center justify-between gap-3 text-left" onClick={()=>setRevenueOverviewOpen(v=>!v)} aria-expanded={revenueOverviewOpen}><span><CardTitle className="font-serif text-lg text-primary">Revenue overview</CardTitle><span className="block text-xs text-muted-foreground mt-1">Confirmed reservations, grouped by check-in date.</span></span><ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${revenueOverviewOpen?"rotate-180":""}`} /></button></CardHeader>{revenueOverviewOpen && <CardContent className="grid grid-cols-3 gap-3"><div className="rounded-xl bg-muted/40 p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Today</p><p className="text-lg sm:text-xl font-semibold text-primary mt-1 tabular-nums">${revenueToday.toLocaleString("en-US",{maximumFractionDigits:0})}</p></div><div className="rounded-xl bg-muted/40 p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">This month</p><p className="text-lg sm:text-xl font-semibold text-primary mt-1 tabular-nums">${revenueMonth.toLocaleString("en-US",{maximumFractionDigits:0})}</p></div><div className="rounded-xl bg-muted/40 p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">This year</p><p className="text-lg sm:text-xl font-semibold text-primary mt-1 tabular-nums">${revenueYear.toLocaleString("en-US",{maximumFractionDigits:0})}</p></div></CardContent>}</Card>
      </div>}
      {canManageRooms && <Card className="mt-4 border-border/60 shadow-sm"><CardHeader className="pb-2"><div className="flex flex-wrap items-center justify-between gap-2"><div><CardTitle className="font-serif text-base text-primary">Availability search</CardTitle><p className="text-xs text-muted-foreground mt-1">Room inventory by category for the selected dates.</p></div><div className="flex items-center gap-1"><div className="relative"><Button size="sm" variant="outline" className="h-8 text-xs" onClick={()=>setCheckoutDropdownOpen(v=>!v)} aria-expanded={checkoutDropdownOpen}><span>Expected checkouts ({upcomingCheckouts.length})</span><ChevronDown className={`h-3.5 w-3.5 ml-1 transition-transform ${checkoutDropdownOpen?"rotate-180":""}`} /></Button>{checkoutDropdownOpen && <div className="absolute right-0 top-full z-30 mt-2 w-[min(360px,calc(100vw-2.5rem))] rounded-lg border bg-white p-3 shadow-xl"><div className="flex items-center justify-between mb-2"><p className="text-xs font-semibold text-primary">Upcoming guest checkouts</p><span className="text-[10px] text-muted-foreground">Current stays</span></div><div className="max-h-64 overflow-y-auto space-y-2">{upcomingCheckouts.length ? upcomingCheckouts.map((b:any)=><div key={b.id} className="flex items-start justify-between gap-3 border-b last:border-0 pb-2 last:pb-0"><div className="min-w-0"><p className="text-xs font-medium truncate">{b.guest_name || "Guest"} · Room {b.room_number || "—"}</p><p className="text-[10px] text-muted-foreground truncate">{b.room_type || b.room_category || "Room"} · {b.booking_reference || "Reservation"}</p></div><span className="shrink-0 text-[11px] font-semibold tabular-nums">{String(b.check_out).slice(0,10)}</span></div>) : <p className="text-xs text-muted-foreground py-3">No current guests have an upcoming checkout date.</p>}</div></div>}</div><Button size="sm" variant="ghost" onClick={()=>setActiveTab("rooms")}>Manage rooms</Button></div></div></CardHeader><CardContent className="pt-2 pb-3 space-y-3"><div className="flex flex-wrap items-end gap-2"><label className="space-y-1 text-xs font-medium">Check-in<Input className="h-8 text-xs" type="date" value={inventoryCheckIn} onChange={e=>setInventoryCheckIn(e.target.value)} /></label><label className="space-y-1 text-xs font-medium">Check-out<Input className="h-8 text-xs" type="date" min={inventoryCheckIn || undefined} value={inventoryCheckOut} onChange={e=>setInventoryCheckOut(e.target.value)} /></label><Button size="sm" variant="outline" className="h-8" onClick={()=>{setInventoryCheckIn("");setInventoryCheckOut("");}} disabled={!inventoryCheckIn&&!inventoryCheckOut}>Clear dates</Button></div>{!inventoryCheckIn||!inventoryCheckOut ? <p className="text-xs text-muted-foreground">Select both dates to calculate availability.</p> : inventoryCheckOut<=inventoryCheckIn ? <p className="text-xs text-destructive">Check-out must be after check-in.</p> : availabilityQuery.isLoading ? <p className="text-xs text-muted-foreground">Checking availability…</p> : availabilityQuery.isError ? <p className="text-xs text-destructive">Availability could not be loaded. Refresh to try again.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-xs"><thead><tr className="border-b text-left text-[10px] uppercase tracking-wide text-muted-foreground"><th className="py-2 pr-3">Room category</th><th className="py-2 px-2">Total units</th><th className="py-2 px-2">Available</th><th className="py-2 px-2">Booked / occupied</th><th className="py-2 px-2">Out of service</th></tr></thead><tbody className="divide-y">{Object.entries(inventoryByType).map(([type,stats])=><tr key={type}><td className="py-2 pr-3 font-semibold">{type}</td><td className="py-2 px-2 font-semibold tabular-nums">{stats.total}</td><td className="py-2 px-2 font-semibold text-emerald-700">{stats.available}</td><td className="py-2 px-2">{stats.booked}</td><td className="py-2 px-2">{stats.unavailable}</td></tr>)}</tbody></table></div>}</CardContent></Card>}
      {canViewBookings && <Card className="mt-4 border-border/60 shadow-sm"><CardHeader className="pb-2"><div className="flex items-center justify-between gap-3"><button type="button" className="min-w-0 flex-1 text-left" onClick={()=>setRecentBookingsOpen(v=>!v)} aria-expanded={recentBookingsOpen}><span className="block font-serif text-lg font-semibold text-primary">Recent bookings</span><span className="mt-1 block text-xs text-muted-foreground">The latest ten reservation records.</span></button><div className="flex items-center gap-2"><Button size="sm" variant="outline" onClick={()=>setActiveTab("bookings")}>View all</Button><Button size="icon" variant="ghost" aria-label={recentBookingsOpen?"Collapse recent bookings":"Expand recent bookings"} onClick={()=>setRecentBookingsOpen(v=>!v)}><ChevronDown className={`h-4 w-4 transition-transform ${recentBookingsOpen?"rotate-180":""}`} /></Button></div></div></CardHeader>{recentBookingsOpen && <CardContent className="p-0"><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-sm"><thead className="bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground"><tr>{["Reference","Guest","Room","Check-in","Total","Status"].map(label=><th key={label} className="px-4 py-3 text-left">{label}</th>)}</tr></thead><tbody className="divide-y divide-border/50">{recentBookings.length ? recentBookings.map(b=><tr key={b.id}><td className="px-4 py-3 font-mono text-xs">{b.booking_reference}</td><td className="px-4 py-3"><p className="font-medium">{b.guest_name || "Guest"}</p><p className="text-xs text-muted-foreground">{b.guest_email}</p></td><td className="px-4 py-3">{b.room_number || "—"} <span className="text-xs text-muted-foreground">{b.room_type || ""}</span></td><td className="px-4 py-3 text-xs">{b.check_in ? format(new Date(b.check_in), "MMM d, yyyy") : "—"}</td><td className="px-4 py-3 font-semibold">{String(b.currency_code || "USD")} {Number(b.total_price).toLocaleString()}</td><td className="px-4 py-3"><StatusPill status={b.status} /></td></tr>) : <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">No bookings yet.</td></tr>}</tbody></table></div></CardContent>}</Card>}

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="h-auto flex flex-wrap justify-start gap-1 bg-white border border-border/70 p-1.5 rounded-xl shadow-sm">
          {canViewBookings && <TabsTrigger value="bookings" className="rounded-lg px-4 py-2.5"><CalendarRange className="h-4 w-4 mr-2" /> Reservations {pendingCount > 0 && <span className="ml-2 rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px]">{pendingCount}</span>}</TabsTrigger>}
          {canManageRooms && <TabsTrigger value="rooms" className="rounded-lg px-4 py-2.5"><BedDouble className="h-4 w-4 mr-2" /> Rooms</TabsTrigger>}
          {canViewUsers && <TabsTrigger value="users" className="rounded-lg px-4 py-2.5"><Users className="h-4 w-4 mr-2" /> Users</TabsTrigger>}
          {canManageSite && <TabsTrigger value="media" className="rounded-lg px-4 py-2.5"><Camera className="h-4 w-4 mr-2" /> Website & alerts</TabsTrigger>}
          {canManageSite && <TabsTrigger value="currency" className="rounded-lg px-4 py-2.5"><DollarSign className="h-4 w-4 mr-2" /> Currency</TabsTrigger>}
        </TabsList>

        <TabsContent value="bookings" className="mt-5">
          <Card className="border-border/60 shadow-sm"><CardHeader className="pb-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle className="font-serif text-xl text-primary">Reservations</CardTitle><p className="text-sm text-muted-foreground mt-1">Review guest bookings and update their status.</p></div>
            <div className="flex flex-wrap gap-2"><div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search guests or reference" className="pl-9 w-64 max-w-full" /></div>
              <Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="w-36"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="pending">Pending</SelectItem><SelectItem value="confirmed">Confirmed</SelectItem><SelectItem value="checked_in">Checked in</SelectItem><SelectItem value="checked_out">Checked out</SelectItem><SelectItem value="completed">Completed</SelectItem><SelectItem value="cancelled">Cancelled</SelectItem></SelectContent></Select></div></div></CardHeader>
            <CardContent className="p-0">{bookingsQuery.isLoading ? <div className="p-6 space-y-3">{Array(4).fill(0).map((_,i)=><Skeleton key={i} className="h-14 w-full" />)}</div> : bookingsQuery.isError ? <div className="p-8 text-center text-sm text-destructive">Could not load reservations. Refresh and try again.</div> : filteredBookings.length === 0 ? <div className="p-12 text-center text-muted-foreground"><CalendarRange className="h-10 w-10 mx-auto mb-3 opacity-30" /><p>No reservations match this filter.</p></div> :
              <div className="overflow-x-auto"><table className="w-full text-sm min-w-[920px]"><thead className="bg-muted/40 text-muted-foreground text-[11px] uppercase tracking-wider"><tr>{["Reference","Guest","Room","Stay","Total","Payment","Status","Update"].map(h=><th key={h} className="text-left font-semibold px-4 py-3">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-border/50">{filteredBookings.map(b=><tr key={b.id} className="hover:bg-muted/20"><td className="px-4 py-3 font-mono text-xs text-primary">{b.booking_reference}</td><td className="px-4 py-3"><p className="font-medium">{b.guest_name || "Guest"}</p><p className="text-xs text-muted-foreground">{b.guest_email}</p></td><td className="px-4 py-3"><p className="font-medium">{b.room_type || "Room"}</p><p className="text-xs text-muted-foreground">#{b.room_number}</p></td><td className="px-4 py-3 text-xs text-muted-foreground">{format(new Date(b.check_in), "MMM d, yyyy")}<br />to {format(new Date(b.check_out), "MMM d, yyyy")}</td><td className="px-4 py-3 font-semibold text-primary">{String(b.currency_code || "USD")} {Number(b.total_price).toLocaleString()}</td><td className="px-4 py-3">{b.payment_status === "completed" ? <Badge variant="secondary" className="bg-emerald-50 text-emerald-700">{String(b.payment_reference || "").startsWith("DEMO-") ? "Demo paid" : "Paid"}</Badge> : <Badge variant="outline">Unpaid</Badge>}</td><td className="px-4 py-3"><div className="space-y-1"><StatusPill status={b.status} />{b.allocation_status === "needs_review" && <Badge variant="outline" className="border-amber-300 text-amber-800">Needs allocation</Badge>}{b.offer_status && b.offer_status !== "none" && <Badge variant="secondary">{String(b.offer_status).replace("_"," ")}</Badge>}</div></td><td className="px-4 py-3">{canManageBookings ? <div className="flex min-w-[220px] flex-col gap-2">{b.allocation_status === "needs_review" && <Select value="" onValueChange={value => allocationMutation.mutate({ id: b.id, room_id: Number(value) })}><SelectTrigger className="h-8 w-full text-xs"><SelectValue placeholder="Allocate an available room" /></SelectTrigger><SelectContent>{rooms.filter(r=>["available","active"].includes(String(r.status).toLowerCase()) && Number(r.capacity)>=Number(b.guests) && !bookings.some(other=>other.id!==b.id && Number(other.room_id)===Number(r.id) && ["pending","confirmed","checked_in"].includes(other.status) && String(other.check_in).slice(0,10)<String(b.check_out).slice(0,10) && String(other.check_out).slice(0,10)>String(b.check_in).slice(0,10))).map(r=><SelectItem key={r.id} value={String(r.id)}>{r.type} · #{r.room_number}</SelectItem>)}</SelectContent></Select>}{b.allocation_status === "needs_review" && <div className="flex gap-1"><Select value={offerRoomSelections[b.id] || ""} onValueChange={value=>setOfferRoomSelections(current=>({...current,[b.id]:value}))}><SelectTrigger className="h-8 flex-1 text-xs"><SelectValue placeholder="Alternative room offer" /></SelectTrigger><SelectContent>{rooms.filter(r=>["available","active"].includes(String(r.status).toLowerCase()) && Number(r.capacity)>=Number(b.guests) && !bookings.some(other=>other.id!==b.id && Number(other.room_id)===Number(r.id) && ["pending","confirmed","checked_in"].includes(other.status) && String(other.check_in).slice(0,10)<String(b.check_out).slice(0,10) && String(other.check_out).slice(0,10)>String(b.check_in).slice(0,10))).map(r=><SelectItem key={r.id} value={String(r.id)}>{r.type} · #{r.room_number}</SelectItem>)}</SelectContent></Select><Button size="sm" variant="outline" disabled={!offerRoomSelections[b.id] || offerMutation.isPending} onClick={()=>offerMutation.mutate({id:b.id,type:"alternative_room",roomId:Number(offerRoomSelections[b.id])})}>Offer</Button></div>} {b.allocation_status === "needs_review" && <Button size="sm" variant="outline" className="text-xs" disabled={offerMutation.isPending} onClick={()=>offerMutation.mutate({id:b.id,type:"refund"})}>Approve refund suggestion</Button>}{b.status === "pending" && <Button size="sm" className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => bookingMutation.mutate({ id: b.id, status: "confirmed" })} disabled={bookingMutation.isPending || b.allocation_status === "needs_review"}><ShieldCheck className="h-3.5 w-3.5 mr-1" /> Confirm</Button>}<Select value={b.status} onValueChange={(value) => bookingMutation.mutate({ id: b.id, status: value as Booking["status"] })}><SelectTrigger className="h-8 w-full text-xs"><SelectValue /></SelectTrigger><SelectContent>{(b.status === "pending" ? ["cancelled"] : ["confirmed","checked_in","checked_out","completed","cancelled"]).map(s=><SelectItem key={s} value={s}>{s === "cancelled" && b.status === "pending" ? "Decline" : s.replace("_"," ")}</SelectItem>)}</SelectContent></Select></div> : <span className="text-xs text-muted-foreground">View only</span>}</td></tr>)}</tbody></table></div>}
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="rooms" className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4"><div><h2 className="font-serif text-xl font-bold text-primary">Room inventory</h2><p className="text-sm text-muted-foreground">Each room number represents one physical room. Add several rooms under the same category.</p></div><div className="flex flex-wrap items-center gap-2"><div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input value={roomSearch} onChange={e=>setRoomSearch(e.target.value)} placeholder="Search room number or type" className="pl-9 w-60 max-w-full" /></div>{canManageRooms && <Button onClick={openNewRoom}><Plus className="h-4 w-4 mr-2" /> Add room</Button>}</div></div>
          <Card className="mb-5 border-border/60 shadow-sm"><CardHeader className="pb-3"><CardTitle className="font-serif text-lg text-primary">Availability search</CardTitle><p className="text-sm text-muted-foreground">Choose dates to see available, booked, and out-of-service rooms by category.</p></CardHeader><CardContent className="space-y-4"><div className="flex flex-wrap items-end gap-3"><label className="text-sm font-medium space-y-1">Check-in<Input type="date" value={inventoryCheckIn} onChange={e=>setInventoryCheckIn(e.target.value)} /></label><label className="text-sm font-medium space-y-1">Check-out<Input type="date" min={inventoryCheckIn || undefined} value={inventoryCheckOut} onChange={e=>setInventoryCheckOut(e.target.value)} /></label><Button variant="outline" onClick={()=>{setInventoryCheckIn("");setInventoryCheckOut("");}} disabled={!inventoryCheckIn && !inventoryCheckOut}>Clear dates</Button></div>{!inventoryCheckIn || !inventoryCheckOut ? <p className="text-sm text-muted-foreground">Select both dates to calculate availability.</p> : inventoryCheckOut <= inventoryCheckIn ? <p className="text-sm text-destructive">Check-out must be after check-in.</p> : availabilityQuery.isLoading ? <p className="text-sm text-muted-foreground">Checking room availability…</p> : availabilityQuery.isError ? <p className="text-sm text-destructive">Availability could not be loaded. Refresh and try again.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead><tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground"><th className="py-3 pr-4">Room category</th><th className="py-3 px-3">Total units</th><th className="py-3 px-3">Available</th><th className="py-3 px-3">Booked / occupied</th><th className="py-3 px-3">Out of service</th></tr></thead><tbody className="divide-y">{Object.entries(inventoryByType).map(([type,stats])=><tr key={type}><td className="py-3 pr-4 font-semibold">{type}</td><td className="py-3 px-3"><div className="flex items-center gap-1"><span className="font-semibold tabular-nums">{stats.total}</span>{canManageRooms && <><Button size="icon" variant="outline" className="h-7 w-7" disabled={adjustRoomUnitsMutation.isPending || stats.total<=0} title="Decrease active room units" onClick={()=>adjustRoomUnitsMutation.mutate({type,delta:-1})}><Minus className="h-3 w-3" /></Button><Button size="icon" variant="outline" className="h-7 w-7" disabled={adjustRoomUnitsMutation.isPending} title="Increase active room units" onClick={()=>adjustRoomUnitsMutation.mutate({type,delta:1})}><Plus className="h-3 w-3" /></Button></>}</div></td><td className="py-3 px-3 font-semibold text-emerald-700">{stats.available}</td><td className="py-3 px-3">{stats.booked}</td><td className="py-3 px-3">{stats.unavailable}</td></tr>)}</tbody></table></div>}
            {inventoryCheckIn && inventoryCheckOut && inventoryCheckOut > inventoryCheckIn && !availabilityQuery.isLoading && !availabilityQuery.isError && <div className="mt-6 space-y-3"><div><h3 className="font-serif text-lg font-bold text-primary">Room-by-room occupancy</h3><p className="text-xs text-muted-foreground">See which physical room is available, booked, occupied or out of service for the selected dates.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm"><thead className="bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground"><tr>{["Room","Category","Availability","Guest / reservation","Stay"].map(label=><th key={label} className="px-3 py-3 text-left">{label}</th>)}</tr></thead><tbody className="divide-y">{filteredRoomsList.map(room=>{const available=availableForDates.some(item=>String(item.id)===String(room.id));const booking=bookings.find(b=>String(b.room_id)===String(room.id)&&["pending","confirmed","checked_in"].includes(b.status)&&String(b.check_in).slice(0,10)<inventoryCheckOut&&String(b.check_out).slice(0,10)>inventoryCheckIn);const outOfService=["maintenance","inactive"].includes(String(room.status).toLowerCase());const state=available?"Available":outOfService?(String(room.status).toLowerCase()==="maintenance"?"Maintenance":"Inactive"):booking?"Booked":String(room.status).toLowerCase()==="occupied"?"Occupied":String(room.status).toLowerCase()==="available"?"Booked / held":"Unavailable";return <tr key={room.id}><td className="px-3 py-3 font-semibold">{room.room_number}</td><td className="px-3 py-3">{room.type}</td><td className="px-3 py-3"><span className="rounded-full border px-2.5 py-1 text-xs">{state}</span></td><td className="px-3 py-3">{booking?<><p className="font-medium">{booking.guest_name||"Guest"}</p><p className="text-xs text-muted-foreground">{booking.booking_reference}</p></>:<span className="text-muted-foreground">—</span>}</td><td className="px-3 py-3 text-xs text-muted-foreground">{booking?String(booking.check_in).slice(0,10)+" to "+String(booking.check_out).slice(0,10):"—"}</td></tr>;})}</tbody></table></div></div>}
          </CardContent></Card>
          {roomsQuery.isLoading ? <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">{Array(6).fill(0).map((_,i)=><Skeleton key={i} className="h-72 rounded-xl" />)}</div> :
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">{filteredRoomsList.map(room=><Card key={room.id} className="overflow-hidden border-border/60 shadow-sm group">
              <div className="h-48 relative bg-muted"><img src={getRoomImage(room)} alt={room.type} className="h-full w-full object-cover" onError={e=>{e.currentTarget.src=DEFAULT_HERO;}} />
                <span className="absolute top-3 left-3 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-primary">Room {room.room_number}</span><span className="absolute top-3 right-3 rounded-full bg-slate-950/70 text-white px-3 py-1 text-[10px] uppercase">{room.status}</span></div>
              <CardContent className="p-5"><div className="flex items-start justify-between gap-2"><div><h3 className="font-serif text-lg font-bold text-primary">{room.type}</h3><p className="text-xs text-muted-foreground mt-1">Floor {room.floor} · Up to {room.capacity} guests</p></div><p className="font-semibold text-primary whitespace-nowrap">{formatHotelPrice(room.price_per_night, baseCurrencyCode, baseCurrencyCode, {})}<span className="text-xs font-normal text-muted-foreground"> / night</span></p></div>
                <p className="text-sm text-muted-foreground line-clamp-2 mt-3">{room.description}</p>{canManageRooms && <Button variant="outline" className="w-full mt-4" onClick={()=>openEditRoom(room)}><Pencil className="h-4 w-4 mr-2" /> Edit room & image</Button>}</CardContent>
            </Card>)}{filteredRoomsList.length===0 && <p className="col-span-full py-10 text-center text-sm text-muted-foreground">No rooms match this search.</p>}</div>}
        </TabsContent>

<TabsContent value="users" className="mt-5"><Card className="border-border/60 shadow-sm"><CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle className="font-serif text-xl text-primary">Users and accounts</CardTitle><p className="text-sm text-muted-foreground mt-1">Review guests and manage administrator access.</p></div><div className="flex flex-wrap items-center gap-2">{canManageUsers && <Button onClick={openCreateAdmin}><Plus className="h-4 w-4 mr-2" /> Add administrator</Button>}<div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input value={userSearch} onChange={e=>setUserSearch(e.target.value)} placeholder="Search name, email or phone" className="pl-9 w-64 max-w-full" /></div></div></div></CardHeader><CardContent className="p-0">{usersQuery.isLoading ? <div className="p-6"><Skeleton className="h-48 w-full" /></div> : usersQuery.isError ? <div className="p-8 text-center text-sm text-destructive">Could not load users. Refresh and try again.</div> : filteredUsers.length === 0 ? <div className="p-10 text-center text-sm text-muted-foreground">No matching accounts found.</div> : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm"><thead className="bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground"><tr>{["Name","Email","Phone","Role","Account status","Joined","Actions"].map(h=><th key={h} className="px-4 py-3 text-left font-semibold">{h}</th>)}</tr></thead><tbody className="divide-y divide-border/50">{filteredUsers.map(u=><tr key={u.id} className="hover:bg-muted/20"><td className="px-4 py-3 font-medium">{u.name}</td><td className="px-4 py-3">{u.email}</td><td className="px-4 py-3 text-muted-foreground">{u.phone || "—"}</td><td className="px-4 py-3 capitalize">{u.role}</td><td className="px-4 py-3">{u.status || "active"}</td><td className="px-4 py-3 text-xs text-muted-foreground">{u.created_at ? format(new Date(u.created_at), "MMM d, yyyy") : "—"}</td><td className="px-4 py-3"><div className="flex gap-2">{u.role === "admin" && canManageUsers && <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={()=>openEditAdminPermissions(u)}>Permissions</Button>}{canManageUsers && <><Select value={u.role} onValueChange={value=>userMutation.mutate({id:u.id,patch:{role:value}})}><SelectTrigger className="h-8 w-28 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="customer">Customer</SelectItem><SelectItem value="admin">Administrator</SelectItem></SelectContent></Select><Select value={u.status || "active"} onValueChange={value=>userMutation.mutate({id:u.id,patch:{status:value}})}><SelectTrigger className="h-8 w-28 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="suspended">Suspended</SelectItem></SelectContent></Select></>}</div></td></tr>)}</tbody></table></div>}</CardContent></Card><p className="mt-3 text-xs text-muted-foreground">Administrator permissions are enforced by the API. Administrators can only grant permissions that they already hold, unless they have full access.</p></TabsContent>

                <TabsContent value="media" className="mt-5">
          <div className="grid lg:grid-cols-[1.25fr_.75fr] gap-5">
            <Card className="overflow-hidden border-border/60 shadow-sm"><div className="relative h-64 md:h-80 bg-muted"><img src={heroCurrent} alt="Current homepage hotel exterior" className="h-full w-full object-cover" onError={e=>{e.currentTarget.src=DEFAULT_HERO;}} /><div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 to-transparent" /><div className="absolute bottom-5 left-5 text-white"><p className="text-[10px] uppercase tracking-[.22em] text-white/70">Homepage hero</p><h3 className="font-serif text-2xl font-bold">Grand Palais exterior</h3></div></div>
              <CardContent className="p-5 space-y-4"><div><h3 className="font-serif text-lg font-bold text-primary">Manage homepage gallery</h3><p className="text-sm text-muted-foreground mt-1">Upload one to five wide hotel photographs. They rotate automatically on the homepage. JPG, PNG or WebP, up to 8 MB each.</p></div>
                <Input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>setHeroImages(Array.from(e.target.files || []).slice(0, 5))} />
                {heroImages.length > 0 && <p className="text-xs text-muted-foreground">{heroImages.length} selected: {heroImages.map(file => file.name).join(", ")}</p>}
                <div className="flex gap-2 overflow-x-auto">{heroGallery.slice(0, 5).map((url: string, index: number) => <img key={url} src={url} alt={"Homepage gallery image " + (index + 1)} className="h-16 w-24 rounded-md object-cover shrink-0" />)}</div>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={saveHero} disabled={!heroImages.length || savingHero} className="w-full sm:w-auto"><Upload className="h-4 w-4 mr-2" /> {savingHero ? "Saving..." : "Upload homepage gallery"}</Button>
                  <Button type="button" variant="outline" onClick={resetHero} disabled={savingHero || (!settingsQuery.data?.home_hero_image && !settingsQuery.data?.home_hero_images)}>Remove custom image</Button>
                </div>
              </CardContent></Card>
            <Card className="border-border/60 shadow-sm"><CardHeader><CardTitle className="font-serif text-lg text-primary">Image guidelines</CardTitle></CardHeader><CardContent className="space-y-4 text-sm text-muted-foreground"><div className="flex gap-3"><ImagePlus className="h-5 w-5 text-primary shrink-0" /><p>Upload up to five landscape photographs. The homepage rotates through them automatically. If no custom images are set, it uses the built-in default hotel photograph.</p></div><div className="flex gap-3"><Camera className="h-5 w-5 text-primary shrink-0" /><p>Room photos can be replaced individually from the Rooms tab. The new image is stored in Supabase Storage and its URL is saved with the room record.</p></div><div className="flex gap-3"><ShieldCheck className="h-5 w-5 text-primary shrink-0" /><p>Only an authenticated administrator can upload or change website images.</p></div></CardContent></Card>
          </div>
          <Card className="mt-5 border-border/60 shadow-sm">
            <CardHeader><CardTitle className="font-serif text-lg text-primary">Admin email notifications</CardTitle><p className="text-sm text-muted-foreground">Receive an email when a guest submits a booking or extends a stay.</p></CardHeader>
            <CardContent className="space-y-4">
              <label className="flex items-center gap-3 text-sm font-medium"><input type="checkbox" checked={notificationsEnabled} onChange={e => setNotificationsEnabled(e.target.checked)} className="h-4 w-4 accent-primary" /> Email me about new bookings and stay extensions</label>
              <div className="space-y-1"><label className="text-sm font-medium" htmlFor="admin-notification-email">Notification email</label><Input id="admin-notification-email" type="email" placeholder="Leave blank to use the primary admin email" value={notificationEmail} onChange={e => setNotificationEmail(e.target.value)} /></div>
              <Button onClick={saveNotificationSettings} disabled={savingHero}>Save notification settings</Button>
            </CardContent>
          </Card>
          <Card className="mt-5 border-border/60 shadow-sm">
            <CardHeader><CardTitle className="font-serif text-lg text-primary">Public website contact details</CardTitle><p className="text-sm text-muted-foreground">These details appear on the Contact Us page. Update them here whenever the hotel's contact information changes.</p></CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1"><label className="text-sm font-medium" htmlFor="public-contact-email">Public email address</label><Input id="public-contact-email" type="email" placeholder="hotel@example.com" value={publicContactEmail} onChange={e => setPublicContactEmail(e.target.value)} /></div>
              <div className="space-y-1"><label className="text-sm font-medium" htmlFor="public-contact-phone">Public phone number</label><Input id="public-contact-phone" type="tel" placeholder="+234..." value={publicContactPhone} onChange={e => setPublicContactPhone(e.target.value)} /></div>
              <div className="space-y-1"><label className="text-sm font-medium" htmlFor="public-contact-address">Hotel address</label><Input id="public-contact-address" placeholder="Street, city, state" value={publicContactAddress} onChange={e => setPublicContactAddress(e.target.value)} /></div>
              <div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1"><label className="text-sm font-medium" htmlFor="public-contact-latitude">Google Maps latitude</label><Input id="public-contact-latitude" type="number" step="any" min="-90" max="90" placeholder="e.g. 9.896..." value={publicContactLatitude} onChange={e => setPublicContactLatitude(e.target.value)} /></div><div className="space-y-1"><label className="text-sm font-medium" htmlFor="public-contact-longitude">Google Maps longitude</label><Input id="public-contact-longitude" type="number" step="any" min="-180" max="180" placeholder="e.g. 8.858..." value={publicContactLongitude} onChange={e => setPublicContactLongitude(e.target.value)} /></div></div>
              <p className="text-xs text-muted-foreground">Enter the property pin coordinates from Google Maps. The Contact Us page and footer map will use this exact location.</p>
              <Button onClick={savePublicContact} disabled={savingHero}>Save public contact details</Button>
            </CardContent>
          </Card>
          <Card className="mt-5 border-border/60 shadow-sm">
            <CardHeader><CardTitle className="font-serif text-lg text-primary">Public availability privacy</CardTitle><p className="text-sm text-muted-foreground">Control how much room availability information visitors can see and whether unavailable requests can be submitted.</p></CardHeader>
            <CardContent className="space-y-4">
              <select value={availabilityMode} onChange={e=>setAvailabilityMode(e.target.value)} className="h-10 w-full max-w-sm rounded-md border border-input bg-background px-3 text-sm">
                <option value="standard">Standard Mode</option><option value="semi_safe">Semi-Safe Mode</option><option value="safe">Safe Mode</option>
              </select>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p><strong className="text-foreground">Standard:</strong> normal availability checks and availability information.</p>
                <p><strong className="text-foreground">Semi-Safe:</strong> hide exact available-room counts. Requests for unavailable rooms can be submitted, but remain pending for admin review.</p>
                <p><strong className="text-foreground">Safe:</strong> hide availability information and accept blind requests. Every request remains pending until an administrator checks and allocates a room.</p>
              </div>
              <p className="text-xs text-amber-700">A request in Safe or Semi-Safe mode is not a confirmed reservation. The system will still prevent an administrator from confirming an overlapping room allocation.</p>
              <Button onClick={saveAvailabilityMode} disabled={savingHero}>Save availability mode</Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="currency" className="mt-5">
          <div className="grid lg:grid-cols-[1.1fr_.9fr] gap-5">
            <Card className="border-border/60 shadow-sm">
              <CardHeader><CardTitle className="font-serif text-xl text-primary">Hotel currency</CardTitle><p className="text-sm text-muted-foreground">Set the currency used for room catalogue prices and booking totals. Changing this converts current room prices. Existing bookings and payments stay in their original currency.</p></CardHeader>
              <CardContent className="space-y-5">
                <div className="space-y-2"><label className="text-sm font-semibold">Base currency</label>
                  <select value={baseCurrency} onChange={e=>{setBaseCurrency(e.target.value);setEnabledCurrencies(current=>Array.from(new Set([...current,e.target.value])));}} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                    {CURRENCY_OPTIONS.map(option=><option key={option.code} value={option.code}>{option.label}</option>)}
                  </select>
                  <p className="text-xs text-muted-foreground">This is the hotel's pricing and accounting currency. Room category prices are stored in this currency.</p>
                </div>
                <div className="space-y-3"><label className="text-sm font-semibold">Currencies customers can select</label>
                  <div className="grid sm:grid-cols-2 gap-2">{CURRENCY_OPTIONS.map(option=><label key={option.code} className="flex items-center gap-2 rounded-lg border border-border/70 px-3 py-2 text-sm">
                    <input type="checkbox" checked={enabledCurrencies.includes(option.code)} onChange={e=>setEnabledCurrencies(current=>e.target.checked?Array.from(new Set([...current,option.code])):current.filter(code=>code!==option.code||code===baseCurrency))} className="h-4 w-4 accent-primary" />
                    <span>{option.label}</span>{option.code===baseCurrency&&<span className="ml-auto text-[10px] text-primary font-semibold">BASE</span>}
                  </label>)}</div>
                </div>
                <Button onClick={saveCurrencySettings} disabled={savingHero || currencyQuery.isLoading}>{savingHero ? "Saving currency settings..." : "Save currency settings"}</Button>
              </CardContent>
            </Card>
            <Card className="border-border/60 shadow-sm">
              <CardHeader><CardTitle className="font-serif text-xl text-primary">Exchange rates</CardTitle><p className="text-sm text-muted-foreground">Automatic rates refresh from ExchangeRate-API and are cached server-side. A custom rate overrides the automatic rate for that currency.</p></CardHeader>
              <CardContent className="space-y-4">
                {enabledCurrencies.filter(code=>code!==baseCurrency).map(code=><div key={code} className="grid grid-cols-[1fr_1.2fr] items-center gap-3"><label className="text-sm font-medium">{baseCurrency} → {code}</label><Input type="number" min="0.00000001" step="any" placeholder={"Automatic: "+(currencyQuery.data?.rates?.[code] ? Number(currencyQuery.data.rates[code]).toLocaleString("en",{maximumFractionDigits:6}) : "rate unavailable")} value={customCurrencyRates[code] || ""} onChange={e=>setCustomCurrencyRates(current=>({...current,[code]:e.target.value}))} /></div>)}
                {enabledCurrencies.length<=1&&<p className="text-sm text-muted-foreground">Enable at least one additional currency to configure a display rate.</p>}
                <p className="text-xs text-muted-foreground">Leave a field empty to use the automatic rate. If you change the base currency, manual overrides are reset because they are relative to the previous base.</p>
                <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground"><p><strong>Rate source:</strong> ExchangeRate-API Open Access</p><p className="mt-1">Last rate refresh: {currencyQuery.data?.rate_updated_at ? new Date(currencyQuery.data.rate_updated_at).toLocaleString() : "Not yet recorded"}</p><p className="mt-1">Rates are indicative display conversions, not payment settlement rates.</p><a className="mt-2 inline-block underline" href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">ExchangeRate-API attribution</a></div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>

    {adminEditorOpen && <div className="fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-sm p-3 sm:p-6 flex items-center justify-center" onMouseDown={e=>{if(e.target===e.currentTarget)setAdminEditorOpen(false);}}><div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto"><div className="p-5 border-b flex items-center justify-between"><div><p className="text-[10px] uppercase tracking-[.2em] text-muted-foreground">Access control</p><h2 className="font-serif text-2xl font-bold text-primary mt-1">{editingAdmin ? "Administrator permissions" : "Add administrator"}</h2></div><button type="button" onClick={()=>setAdminEditorOpen(false)} className="text-2xl text-muted-foreground px-2" aria-label="Close">×</button></div><form className="p-5 space-y-4" onSubmit={e=>{e.preventDefault();adminAccountMutation.mutate();}}>{!editingAdmin && <div className="grid sm:grid-cols-2 gap-3"><label className="space-y-1.5 text-sm font-medium">Full name<Input required value={adminName} onChange={e=>setAdminName(e.target.value)} /></label><label className="space-y-1.5 text-sm font-medium">Email address<Input required type="email" value={adminEmail} onChange={e=>setAdminEmail(e.target.value)} /></label><label className="sm:col-span-2 space-y-1.5 text-sm font-medium">Temporary password<Input required type="password" minLength={12} value={adminPassword} onChange={e=>setAdminPassword(e.target.value)} placeholder="At least 12 characters" /><span className="text-xs text-muted-foreground">The new administrator can reset this password after signing in.</span></label></div>}{editingAdmin && <p className="text-sm text-muted-foreground">Permissions for {editingAdmin.name} ({editingAdmin.email}).</p>}<div className="space-y-3"><p className="text-sm font-semibold text-primary">Choose what this administrator can do</p>{[["bookings.view","View reservations"],["bookings.manage","Manage reservations and booking statuses"],["rooms.manage","Add, edit and manage rooms"],["users.view","View user accounts"],["users.manage","Create administrators and manage users"],["site.manage","Change homepage images and website settings"]].map(([key,label])=><label key={key} className="flex items-start gap-3 rounded-lg border p-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={Boolean(adminPermissions[key])} onChange={e=>setAdminPermissions(current=>({...current,[key]:e.target.checked}))} /><span>{label}</span></label>)}</div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={()=>setAdminEditorOpen(false)}>Cancel</Button><Button type="submit" disabled={adminAccountMutation.isPending || !Object.values(adminPermissions).some(Boolean)}>{adminAccountMutation.isPending ? "Saving..." : editingAdmin ? "Save permissions" : "Create administrator"}</Button></div></form></div></div>}
    {roomEditorOpen && <div className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm p-3 sm:p-6 flex items-center justify-center" onMouseDown={e=>{if(e.target===e.currentTarget)setRoomEditorOpen(false);}}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
        <div className="p-5 sm:p-6 border-b flex items-center justify-between"><div><p className="text-[10px] uppercase tracking-[.2em] text-muted-foreground">Inventory management</p><h2 className="font-serif text-2xl font-bold text-primary mt-1">{editingRoom ? `Edit room ${editingRoom.room_number}` : "Add a room"}</h2></div><button onClick={()=>setRoomEditorOpen(false)} className="text-2xl text-muted-foreground px-2" aria-label="Close">×</button></div>
        <form className="p-5 sm:p-6 space-y-4" onSubmit={e=>{e.preventDefault();saveRoomMutation.mutate();}}>
          {!editingRoom && <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={bulkRoomMode} onChange={e=>setBulkRoomMode(e.target.checked)} className="h-4 w-4 accent-primary" /> Add multiple physical rooms under this category</label>}
          <div className="grid sm:grid-cols-2 gap-4">{bulkRoomMode && !editingRoom ? <div className="sm:col-span-2 grid grid-cols-2 gap-3"><label className="space-y-1.5 text-sm font-medium">Number of rooms<Input type="number" min="1" max="100" required value={bulkRoomQuantity} onChange={e=>setBulkRoomQuantity(e.target.value)} /><span className="text-xs text-muted-foreground">How many rooms to add under this category.</span></label><label className="space-y-1.5 text-sm font-medium">Starting room number<Input required value={bulkRoomStartNumber} onChange={e=>setBulkRoomStartNumber(e.target.value)} placeholder="101 or A101" /><span className="text-xs text-muted-foreground">Room numbers are generated in sequence.</span></label><p className="col-span-2 text-xs text-muted-foreground">Example: quantity 5 and starting number 101 creates rooms 101, 102, 103, 104 and 105.</p></div> : <label className="space-y-1.5 text-sm font-medium">Room number<Input required value={draft.room_number} onChange={e=>setDraft({...draft,room_number:e.target.value})} /></label>}
            <label className="space-y-1.5 text-sm font-medium">Room category<select className="w-full h-10 rounded-md border bg-white px-3" value={draft.type} onChange={e=>setDraft({...draft,type:e.target.value})}>{["Standard Room","Deluxe Room","Suite","Family Room","Executive Suite"].map(t=><option key={t}>{t}</option>)}</select></label>
            <label className="space-y-1.5 text-sm font-medium">Floor<Input type="number" min="1" value={draft.floor} onChange={e=>setDraft({...draft,floor:e.target.value})} /></label>
            <label className="space-y-1.5 text-sm font-medium">Maximum guests<Input type="number" min="1" value={draft.capacity} onChange={e=>setDraft({...draft,capacity:e.target.value})} /></label>
            <label className="space-y-1.5 text-sm font-medium">Price per night ({baseCurrencyCode})<Input type="number" min="1" step="0.01" required value={draft.price_per_night} onChange={e=>setDraft({...draft,price_per_night:e.target.value})} /></label>
            <label className="space-y-1.5 text-sm font-medium">Availability<select className="w-full h-10 rounded-md border bg-white px-3" value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value})}>{["available","occupied","maintenance","inactive"].map(s=><option key={s} value={s}>{s.replace("_"," ")}</option>)}</select></label>
          </div>
          <label className="block space-y-1.5 text-sm font-medium">Description<textarea className="w-full rounded-md border bg-white p-3 min-h-24" value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})} /></label>
          <label className="block space-y-1.5 text-sm font-medium">Amenities <span className="font-normal text-muted-foreground">(comma separated)</span><Input value={draft.amenities} onChange={e=>setDraft({...draft,amenities:e.target.value})} /></label>
          <div className="rounded-xl border border-dashed p-4 space-y-3"><div><p className="text-sm font-semibold">Room photo gallery</p><p className="text-xs text-muted-foreground mt-1">Upload up to 10 JPG, PNG or WebP photographs. Maximum 8 MB per image.</p></div>
            {editingRoom && <div className="flex gap-3 overflow-x-auto pb-1">{currentRoomImages.map((image,index)=><div key={image} className="relative shrink-0"><img src={image} alt={"Current room view " + (index + 1)} className="h-24 w-32 object-cover rounded-lg" /><button type="button" onClick={()=>setCurrentRoomImages(images=>images.filter((_,i)=>i!==index))} className="absolute -right-2 -top-2 h-7 w-7 rounded-full bg-slate-900 text-white shadow flex items-center justify-center" aria-label={"Remove room photograph " + (index + 1)}>×</button></div>)}</div>}
            {editingRoom && currentRoomImages.length === 0 && <p className="text-xs text-muted-foreground">No custom room photographs selected. The website will use its standard fallback image for this room.</p>}
            {editingRoom && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={replaceRoomGallery} onChange={e=>setReplaceRoomGallery(e.target.checked)} className="h-4 w-4 accent-primary" /> Replace the current gallery instead of adding to it</label>}
            <Input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>setRoomImages(Array.from(e.target.files || []).slice(0,10))} />
            <p className="text-xs text-muted-foreground">{roomImages.length ? roomImages.length + " new photograph(s) selected. " + (editingRoom && !replaceRoomGallery ? "They will be added to the existing gallery." : "They will become the new gallery.") : "Choose photographs to add or replace the current gallery."}</p></div>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={()=>setRoomEditorOpen(false)}>Cancel</Button><Button type="submit" disabled={saveRoomMutation.isPending}>{saveRoomMutation.isPending ? "Saving..." : editingRoom ? "Save changes" : "Create room"}</Button></div>
        </form>
      </div>
    </div>}
  </div>;
}
