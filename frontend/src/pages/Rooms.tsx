import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { motion } from "framer-motion";
import { Filter, SlidersHorizontal, Users, BedDouble } from "lucide-react";

import { api, getRoomImage, getRoomAmenities, getSelectedCurrency, setSelectedCurrency, formatHotelPrice } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";

export default function Rooms() {
  const [location] = useLocation();
  const searchParams = new URLSearchParams(window.location.search);
  
  const initialCapacity = searchParams.get("capacity") || "all";
  
  const [typeFilter, setTypeFilter] = useState("all");
  const [capacityFilter, setCapacityFilter] = useState(initialCapacity);
  const [priceRange, setPriceRange] = useState([Number.MAX_SAFE_INTEGER]); // Max price in base currency
  const [checkIn, setCheckIn] = useState(searchParams.get("check_in") || "");
  const [checkOut, setCheckOut] = useState(searchParams.get("check_out") || "");
  const { data: currencySettings } = useQuery({ queryKey: ["currency-settings"], queryFn: api.getCurrencySettings });
  const { data: siteSettings } = useQuery({ queryKey: ["site-settings"], queryFn: api.getSiteSettings });
  const [displayCurrency, setDisplayCurrency] = useState(getSelectedCurrency());
  useEffect(() => { const sync = () => setDisplayCurrency(getSelectedCurrency()); window.addEventListener("hotel-currency-change", sync); return () => window.removeEventListener("hotel-currency-change", sync); }, []);
  useEffect(() => { const enabled = currencySettings?.enabled_currencies || []; if (currencySettings && enabled.length && !enabled.includes(displayCurrency)) { setDisplayCurrency(currencySettings.base_currency); setSelectedCurrency(currencySettings.base_currency); } }, [currencySettings?.enabled_currencies?.join("|")]);

  const { data: rooms, isLoading: roomsLoading } = useQuery({
    queryKey: ["rooms"],
    queryFn: () => api.getRooms(),
  });
  const validDates = Boolean(checkIn && checkOut && checkOut > checkIn);
  const { data: availableRooms, isLoading: availabilityLoading, isError: availabilityError } = useQuery({
    queryKey: ["public-room-availability", checkIn, checkOut],
    queryFn: () => api.getAvailableRooms(checkIn, checkOut),
    enabled: validDates,
    refetchInterval: validDates ? 30000 : false,
  });
  const isLoading = roomsLoading || (validDates && availabilityLoading);
  const privacyMode = siteSettings?.availability_mode || "standard";
  const sourceRooms = validDates && privacyMode === "standard" ? (availableRooms || []) : (rooms || []);
  const maxCataloguePrice = Math.max(0, ...(rooms || []).map((room: any) => Number(room.price_per_night) || 0));
  const maxFilterPrice = Math.max(1000, Math.ceil(maxCataloguePrice / 1000) * 1000);
  useEffect(() => {
    if (maxCataloguePrice > 0 && priceRange[0] === Number.MAX_SAFE_INTEGER) setPriceRange([maxFilterPrice]);
  }, [maxCataloguePrice, maxFilterPrice, priceRange]);

  const filteredRooms = useMemo(() => {
    if (!sourceRooms) return [];
    return sourceRooms.filter((room: any) => {
      const matchType = typeFilter === "all" || room.type === typeFilter;
      const matchCapacity = capacityFilter === "all" || room.capacity >= parseInt(capacityFilter);
      const matchPrice = parseFloat(room.price_per_night) <= priceRange[0];
      return matchType && matchCapacity && matchPrice;
    });
  }, [sourceRooms, typeFilter, capacityFilter, priceRange]);

  const availabilityByType = useMemo(() => sourceRooms.reduce((acc: Record<string, number>, room: any) => {
    acc[room.type] = (acc[room.type] || 0) + 1;
    return acc;
  }, {}), [sourceRooms]);
  const roomDetailHref = (roomId: number) => {
    const params = new URLSearchParams();
    if (checkIn) params.set("check_in", checkIn);
    if (checkOut) params.set("check_out", checkOut);
    if (capacityFilter !== "all") params.set("capacity", capacityFilter);
    const query = params.toString();
    return `/rooms/${roomId}${query ? `?${query}` : ""}`;
  };

  return (
    <div className="container mx-auto px-4 py-12">
      <div className="mb-12 text-center max-w-2xl mx-auto">
        <h1 className="text-4xl md:text-5xl font-serif font-bold text-primary mb-4">Our Accommodations</h1>
        <p className="text-muted-foreground">
          Find your perfect sanctuary. Each room is designed with meticulous attention to detail and your absolute comfort in mind.
        </p>
      </div>

      <div className="flex flex-col lg:flex-row gap-8">
        {/* Filters Sidebar */}
        <div className="w-full lg:w-64 shrink-0 space-y-8">
          <div className="bg-card p-6 rounded-xl border border-border sticky top-24">
            <div className="flex items-center gap-2 mb-6 text-primary font-serif font-bold text-xl">
              <SlidersHorizontal className="h-5 w-5" />
              <span>Filters</span>
            </div>

            <div className="space-y-6">
              <div className="space-y-3">
                <label className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Check availability</label>
                <label className="block text-xs text-muted-foreground">Check-in</label>
                <input type="date" value={checkIn} onChange={e=>setCheckIn(e.target.value)} className="w-full h-10 rounded-md border bg-background px-3 text-sm" />
                <label className="block text-xs text-muted-foreground">Check-out</label>
                <input type="date" min={checkIn || undefined} value={checkOut} onChange={e=>setCheckOut(e.target.value)} className="w-full h-10 rounded-md border bg-background px-3 text-sm" />
                {(checkIn || checkOut) && <Button variant="ghost" size="sm" className="px-0" onClick={()=>{setCheckIn("");setCheckOut("");}}>Clear dates</Button>}
                {checkIn && checkOut && checkOut <= checkIn && <p className="text-xs text-destructive">Check-out must be after check-in.</p>}
                {validDates && availabilityError && <p className="text-xs text-destructive">Could not check availability. Please try again.</p>}
              </div>
              <div className="space-y-3">
                <label className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Room Type</label>
                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger data-testid="filter-type">
                    <SelectValue placeholder="All Types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="Standard Room">Standard Room</SelectItem>
                    <SelectItem value="Deluxe Room">Deluxe Room</SelectItem>
                    <SelectItem value="Suite">Suite</SelectItem>
                    <SelectItem value="Family Room">Family Room</SelectItem>
                    <SelectItem value="Executive Suite">Executive Suite</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-3">
                <label className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Guests</label>
                <Select value={capacityFilter} onValueChange={setCapacityFilter}>
                  <SelectTrigger data-testid="filter-capacity">
                    <SelectValue placeholder="Any Capacity" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any Capacity</SelectItem>
                    <SelectItem value="1">1+ Guests</SelectItem>
                    <SelectItem value="2">2+ Guests</SelectItem>
                    <SelectItem value="3">3+ Guests</SelectItem>
                    <SelectItem value="4">4+ Guests</SelectItem>
                    <SelectItem value="6">6+ Guests</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-4">
                <div className="flex justify-between">
                  <label className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Max Price</label>
                  <span className="text-sm font-mono text-primary">{formatHotelPrice(priceRange[0], displayCurrency, currencySettings?.base_currency || "NGN", currencySettings?.rates || {})}</span>
                </div>
                <Slider
                  max={maxFilterPrice}
                  step={Math.max(50, Math.ceil(maxFilterPrice / 100))}
                  value={priceRange}
                  onValueChange={setPriceRange}
                  data-testid="filter-price"
                />
              </div>

              <Button 
                variant="outline" 
                className="w-full mt-4"
                onClick={() => {
                  setTypeFilter("all");
                  setCapacityFilter("all");
                  setPriceRange([maxFilterPrice]);
                  setCheckIn("");
                  setCheckOut("");
                }}
              >
                Reset Filters
              </Button>
            </div>
          </div>
        </div>

        {/* Room Grid */}
        <div className="flex-1">
          <div className="mb-6 flex justify-between items-center">
            <div>
              <h2 className="text-xl font-medium">
                {isLoading ? "Loading rooms..." : privacyMode !== "standard" && validDates ? "Rooms available to request" : `${filteredRooms.length} ${validDates ? "Rooms available for your dates" : "Rooms in our inventory"}`}
              </h2>
              {validDates && privacyMode === "standard" && !availabilityError && <div className="mt-2 flex flex-wrap gap-2">{Object.entries(availabilityByType).map(([type,count])=><span key={type} className="rounded-full border bg-card px-3 py-1 text-xs text-muted-foreground">{type}: <strong className="text-primary">{count} available</strong></span>)}</div>}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {isLoading ? (
              Array(6).fill(0).map((_, i) => (
                <div key={i} className="flex flex-col space-y-3">
                  <Skeleton className="h-64 rounded-xl" />
                  <Skeleton className="h-6 w-2/3" />
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ))
            ) : filteredRooms.length === 0 ? (
              <div className="col-span-2 py-20 text-center bg-muted/30 rounded-xl border border-dashed border-border">
                <BedDouble className="h-12 w-12 mx-auto text-muted-foreground mb-4 opacity-50" />
                <h3 className="text-xl font-serif text-primary mb-2">No rooms found</h3>
                <p className="text-muted-foreground">Try adjusting your filters to see more results.</p>
              </div>
            ) : (
              filteredRooms.map((room: any, idx: number) => (
                <motion.div
                  key={room.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  className="h-full"
                >
                  <Card className="h-full flex flex-col overflow-hidden group hover:shadow-lg transition-all border-border/60">
                    <div className="h-56 relative overflow-hidden bg-muted">
                      {getRoomImage(room) ? (
                        <img 
                          src={getRoomImage(room)} 
                          alt={room.type} 
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                        />
                      ) : (
                        <div className={`w-full h-full flex items-center justify-center font-serif text-2xl text-white/50 capitalize group-hover:scale-105 transition-transform duration-700 ${
                          room.type === 'presidential' ? 'bg-gradient-to-br from-slate-900 to-slate-700' :
                          room.type === 'deluxe' ? 'bg-gradient-to-br from-amber-900 to-amber-700' :
                          room.type === 'suite' ? 'bg-gradient-to-br from-emerald-900 to-emerald-700' :
                          room.type === 'double' ? 'bg-gradient-to-br from-blue-900 to-blue-700' :
                          'bg-gradient-to-br from-stone-600 to-stone-400'
                        }`}>
                          {room.type}
                        </div>
                      )}
                      <div className="absolute top-4 right-4 bg-background/90 backdrop-blur text-primary px-3 py-1 rounded-full text-sm font-bold shadow-sm">
                        {formatHotelPrice(room.price_per_night, displayCurrency, currencySettings?.base_currency || "NGN", currencySettings?.rates || {})} <span className="text-xs font-normal text-muted-foreground">/ night</span>
                      </div>
                    </div>
                    <CardContent className="p-6 flex-1 flex flex-col">
                      <div className="flex justify-between items-start mb-3">
                        <h3 className="text-2xl font-serif font-bold capitalize text-primary">{room.type}</h3>
                        <Badge variant="outline" className="flex items-center gap-1 font-mono">
                          <Users className="h-3 w-3" /> {room.capacity}
                        </Badge>
                      </div>
                      
                      <p className="text-muted-foreground text-sm line-clamp-2 mb-6 flex-1">
                        {room.description || `Experience ultimate comfort in our ${room.type} room, perfectly appointed for your stay.`}
                      </p>
                      
                      <div className="flex flex-wrap gap-2 mb-6">
                        {(getRoomAmenities(room.amenities).length ? getRoomAmenities(room.amenities) : ['Wi-Fi', 'Room Service', 'Mini Bar']).slice(0, 3).map((amenity: string, i: number) => (
                          <Badge key={i} variant="secondary" className="text-xs bg-muted/50 text-muted-foreground">
                            {amenity.trim()}
                          </Badge>
                        ))}
                        {(getRoomAmenities(room.amenities).length > 3) && (
                          <Badge variant="secondary" className="text-xs bg-muted/50 text-muted-foreground">
                            +{getRoomAmenities(room.amenities).length - 3} more
                          </Badge>
                        )}
                      </div>

                      <Button asChild className="w-full h-12" data-testid={`btn-book-${room.id}`}>
                        <Link href={roomDetailHref(room.id)}>Book Now</Link>
                      </Button>
                    </CardContent>
                  </Card>
                </motion.div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
