import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { addDays, format } from "date-fns";
import { Calendar as CalendarIcon, Users, ArrowRight } from "lucide-react";
import { DayPicker } from "react-day-picker";
import "react-day-picker/dist/style.css";
import { motion } from "framer-motion";

import { api, getRoomImage, getSelectedCurrency, setSelectedCurrency, formatHotelPrice } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

const DEFAULT_HERO = "https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=1920&q=80";

export default function Home() {
  const [, setLocation] = useLocation();
  const [dateRange, setDateRange] = useState<{ from?: Date; to?: Date }>({});
  const [guests, setGuests] = useState("1");
  const { data: siteSettings } = useQuery({ queryKey: ["site-settings"], queryFn: api.getSiteSettings });
  const { data: currencySettings } = useQuery({ queryKey: ["currency-settings"], queryFn: api.getCurrencySettings });
  const [displayCurrency, setDisplayCurrency] = useState(getSelectedCurrency());
  useEffect(() => {
    const syncCurrency = () => setDisplayCurrency(getSelectedCurrency());
    window.addEventListener("hotel-currency-change", syncCurrency);
    return () => window.removeEventListener("hotel-currency-change", syncCurrency);
  }, []);
  useEffect(() => {
    const enabled = currencySettings?.enabled_currencies || [];
    if (currencySettings && enabled.length && !enabled.includes(displayCurrency)) { setDisplayCurrency(currencySettings.base_currency); setSelectedCurrency(currencySettings.base_currency); }
  }, [currencySettings?.enabled_currencies?.join("|")]);
  const heroImages = (() => {
    try { const parsed = JSON.parse(siteSettings?.home_hero_images || "[]"); if (Array.isArray(parsed) && parsed.length) return parsed.filter((value: unknown) => typeof value === "string"); } catch { /* Legacy single-image setting. */ }
    return [siteSettings?.home_hero_image || DEFAULT_HERO];
  })();
  const [heroIndex, setHeroIndex] = useState(0);
  useEffect(() => { setHeroIndex(0); }, [heroImages.join("|")]);
  useEffect(() => {
    if (heroImages.length < 2) return;
    const timer = window.setInterval(() => setHeroIndex(index => (index + 1) % heroImages.length), 5500);
    return () => window.clearInterval(timer);
  }, [heroImages.length]);
  const heroImage = heroImages[heroIndex] || DEFAULT_HERO;
  const availabilityCheckIn = dateRange.from ? format(dateRange.from, "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd");
  const availabilityCheckOut = dateRange.to ? format(dateRange.to, "yyyy-MM-dd") : format(addDays(dateRange.from || new Date(), 1), "yyyy-MM-dd");
  const { data: availableRooms, isLoading: availabilityLoading, isError: availabilityError } = useQuery({
    queryKey: ["home-availability", availabilityCheckIn, availabilityCheckOut],
    queryFn: () => api.getAvailableRooms(availabilityCheckIn, availabilityCheckOut),
    refetchInterval: 30000,
  });

  const handleSearch = () => {
    const params = new URLSearchParams();
    if (guests) params.set("capacity", guests);
    if (dateRange.from) params.set("check_in", format(dateRange.from, "yyyy-MM-dd"));
    if (dateRange.to) params.set("check_out", format(dateRange.to, "yyyy-MM-dd"));
    setLocation(`/rooms?${params.toString()}`);
  };

  const { data: featuredRooms, isLoading } = useQuery({
    queryKey: ["rooms", "featured"],
    queryFn: () => api.getRooms({ per_page: "6" }),
  });

  return (
    <div className="flex flex-col min-h-screen">
      <section className="relative min-h-[760px] h-[88vh] w-full flex items-center justify-center overflow-hidden">
        <motion.img key={heroImage} initial={{ opacity: 0.35 }} animate={{ opacity: 1 }} transition={{ duration: 1.1 }} src={heroImage} alt="Grand Palais hotel exterior" fetchPriority="high" onError={event => { if (event.currentTarget.src !== DEFAULT_HERO) event.currentTarget.src = DEFAULT_HERO; }} className="absolute inset-0 z-0 h-full w-full object-cover object-center" />
        <div className="absolute inset-0 z-[1] bg-gradient-to-b from-slate-950/55 via-slate-950/45 to-slate-950/70" />
        <div className="container relative z-10 mx-auto px-4 flex flex-col items-center text-center pt-20">
          <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: "easeOut" }}>
            <Badge variant="outline" className="mb-6 text-white border-white/40 bg-white/10 backdrop-blur-sm px-4 py-1 text-sm tracking-widest uppercase">
              Welcome to Luxury
            </Badge>
            <h1 className="text-5xl md:text-7xl lg:text-8xl font-serif font-bold text-white mb-6 drop-shadow-lg">Grand Palais</h1>
            <p className="text-lg md:text-xl text-white/90 max-w-2xl mx-auto mb-12 font-light tracking-wide">
              An unhurried boutique experience where elegance meets modern comfort.
            </p>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.2, ease: "easeOut" }}
            className="bg-background/95 backdrop-blur-md p-4 md:p-6 rounded-xl shadow-2xl w-full max-w-4xl flex flex-col md:flex-row gap-4 items-end">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full flex-1">
              <div className="space-y-2 text-left w-full">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground ml-1">Dates</label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className={cn("w-full justify-start text-left font-normal bg-white h-12", !dateRange.from && "text-muted-foreground")} data-testid="btn-date-picker">
                      <CalendarIcon className="mr-2 h-4 w-4 text-primary" />
                      {dateRange.from ? (dateRange.to ? <>{format(dateRange.from, "LLL dd, y")} - {format(dateRange.to, "LLL dd, y")}</> : format(dateRange.from, "LLL dd, y")) : <span>Check in - Check out</span>}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <DayPicker mode="range" selected={{ from: dateRange.from, to: dateRange.to }}
                      onSelect={(range) => setDateRange({ from: range?.from, to: range?.to })}
                      disabled={{ before: new Date() }} numberOfMonths={2} />
                  </PopoverContent>
                </Popover>
              </div>
              <div className="space-y-2 text-left w-full">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground ml-1">Guests</label>
                <Select value={guests} onValueChange={setGuests}>
                  <SelectTrigger className="w-full bg-white h-12" data-testid="select-guests">
                    <div className="flex items-center"><Users className="mr-2 h-4 w-4 text-primary" /><SelectValue placeholder="Guests" /></div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 Guest</SelectItem><SelectItem value="2">2 Guests</SelectItem>
                    <SelectItem value="3">3 Guests</SelectItem><SelectItem value="4">4 Guests</SelectItem><SelectItem value="5">5+ Guests</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button size="lg" className="h-12 w-full md:w-auto px-8 text-base tracking-wide" onClick={handleSearch} data-testid="btn-search-rooms">Check Availability</Button>
          </motion.div>
          <div className="mt-12 flex items-center gap-3 text-white/75 text-xs tracking-[0.25em] uppercase"><span className="h-px w-10 bg-white/50" /> Discover Grand Palais <span className="h-px w-10 bg-white/50" /></div>
        </div>
      </section>

      <section className="py-24 bg-card">
        <div className="container mx-auto px-4">
          <div className="flex justify-between items-end mb-12">
            <div><h2 className="text-3xl md:text-4xl font-serif font-bold text-primary mb-4">Featured Accommodations</h2>
              <p className="text-muted-foreground max-w-xl">Discover our thoughtfully designed rooms and suites, tailored for ultimate relaxation.</p></div>
            <Button variant="ghost" asChild className="hidden md:flex group"><Link href="/rooms">View All Rooms <ArrowRight className="ml-2 h-4 w-4 group-hover:translate-x-1 transition-transform" /></Link></Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {isLoading ? Array(3).fill(0).map((_, i) => <div key={i} className="h-96 bg-muted animate-pulse rounded-xl" />) :
              featuredRooms?.slice(0, 3).map((room: any, idx: number) => (
                <motion.div key={room.id} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: idx * 0.1, duration: 0.5 }}>
                  <Link href={`/rooms/${room.id}`}>
                    <Card className="h-full overflow-hidden hover:shadow-xl transition-shadow cursor-pointer group border-border/50">
                      <div className="h-64 relative overflow-hidden bg-muted">
                        <img src={getRoomImage(room)} alt={room.type} loading="lazy"
                          onError={(event) => { event.currentTarget.src = DEFAULT_HERO; }}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
                        <div className="absolute top-4 right-4 bg-background/90 backdrop-blur text-primary px-3 py-1 text-sm font-semibold rounded-full">{formatHotelPrice(room.price_per_night, displayCurrency, currencySettings?.base_currency || "NGN", currencySettings?.rates || {})} / night</div>
                      </div>
                      <CardContent className="p-6">
                        <div className="flex justify-between items-start mb-4"><h3 className="text-xl font-serif font-bold capitalize">{room.type}</h3><Badge variant="secondary" className="font-mono">{room.capacity} Guests</Badge></div>
                        <p className="text-muted-foreground text-sm line-clamp-2 mb-3">{room.description || "A beautiful and comfortable room designed for your perfect stay at Grand Palais."}</p>
                        <p className="text-xs font-semibold text-emerald-700 mb-4">{siteSettings?.availability_mode && siteSettings.availability_mode !== "standard" ? "Availability is confirmed by our reservations team" : availabilityLoading ? "Checking availability…" : availabilityError ? "Check your dates for availability" : `${availableRooms?.filter((available: any) => available.type === room.type).length || 0} ${room.type} rooms available for these dates`}</p>
                        <div className="flex items-center text-primary font-medium text-sm group-hover:text-accent transition-colors">Explore Room <ArrowRight className="ml-1 h-3 w-3" /></div>
                      </CardContent>
                    </Card>
                  </Link>
                </motion.div>
              ))}
          </div>
          <div className="mt-12 text-center md:hidden"><Button variant="outline" asChild><Link href="/rooms">View All Rooms</Link></Button></div>
        </div>
      </section>
    </div>
  );
}
