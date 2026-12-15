import { ReactNode, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Menu, X, MapPin, ChevronDown, ChevronUp } from "lucide-react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, getSelectedCurrency, setSelectedCurrency } from "@/lib/api";

export function Layout({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, logout } = useAuth();
  const [location, setLocation] = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { data: currencySettings } = useQuery({ queryKey: ["currency-settings"], queryFn: api.getCurrencySettings });
  const { data: siteSettings } = useQuery({ queryKey: ["site-settings"], queryFn: api.getSiteSettings });
  const [footerMapOpen, setFooterMapOpen] = useState(false);
  const mapLatitude = siteSettings?.public_contact_latitude || "";
  const mapLongitude = siteSettings?.public_contact_longitude || "";
  const mapAddress = siteSettings?.public_contact_address || "";
  const hasMapCoordinates = mapLatitude !== "" && mapLongitude !== "" && Number.isFinite(Number(mapLatitude)) && Number.isFinite(Number(mapLongitude));
  const footerMapQuery = hasMapCoordinates ? `${mapLatitude},${mapLongitude}` : mapAddress;
  const footerMapEmbed = footerMapQuery ? `https://www.google.com/maps?q=${encodeURIComponent(footerMapQuery)}&output=embed` : "";
  const [currency, setCurrency] = useState(getSelectedCurrency());
  useEffect(() => {
    const sync = () => setCurrency(getSelectedCurrency());
    window.addEventListener("hotel-currency-change", sync);
    return () => window.removeEventListener("hotel-currency-change", sync);
  }, []);
  useEffect(() => {
    const enabled = currencySettings?.enabled_currencies || [];
    if (currencySettings && enabled.length && !enabled.includes(currency)) { setCurrency(currencySettings.base_currency); setSelectedCurrency(currencySettings.base_currency); }
  }, [currencySettings?.enabled_currencies?.join("|")]);
  const currencySelector = currencySettings?.enabled_currencies?.length ? <Select value={currency} onValueChange={value => { setCurrency(value); setSelectedCurrency(value); }}><SelectTrigger className="h-9 w-[104px] text-xs" aria-label="Display currency"><SelectValue /></SelectTrigger><SelectContent>{currencySettings.enabled_currencies.map(code => <SelectItem key={code} value={code}>{code}</SelectItem>)}</SelectContent></Select> : null;

  const handleLogout = async () => {
    await logout();
    setLocation("/");
  };

  return (
    <div className="min-h-screen flex flex-col bg-background font-sans text-foreground">
      <header className="sticky top-0 z-50 w-full border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto px-4 h-20 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <span className="font-serif text-2xl font-bold tracking-tight text-primary">Grand Palais</span>
          </Link>
          
          <nav className="hidden md:flex items-center gap-5">
            {currencySelector}
            <Link href="/rooms" className="text-sm font-medium hover:text-accent transition-colors" data-testid="nav-rooms">
              Rooms & Suites
            </Link>
            <Link href="/contact" className="text-sm font-medium hover:text-accent transition-colors">Contact us</Link>
            {isAuthenticated ? (
              <>
                <Link href="/dashboard" className="text-sm font-medium hover:text-accent transition-colors" data-testid="nav-dashboard">
                  My Bookings
                </Link>
                <Link href="/profile" className="text-sm font-medium hover:text-accent transition-colors">Profile</Link>
                {user?.role === "admin" && user?.portal === "admin" && (
                  <Link href="/admin" className="text-sm font-medium text-amber-600 hover:text-amber-700 transition-colors" data-testid="nav-admin">
                    Admin Panel
                  </Link>
                )}
                <div className="flex items-center gap-4 ml-4">
                  <span className="text-sm text-muted-foreground">Welcome, {user?.name}</span>
                  <Button variant="outline" size="sm" onClick={handleLogout} data-testid="nav-logout">
                    Logout
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-4 ml-4">
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/login" data-testid="nav-login">Login</Link>
                </Button>
                <Button size="sm" asChild>
                  <Link href="/register" data-testid="nav-register">Register</Link>
                </Button>
              </div>
            )}
          </nav>
          <button type="button" className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 text-primary"
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen(open => !open)}>
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        <div className={mobileMenuOpen ? "md:hidden border-t border-border/60 bg-background px-4 py-4" : "hidden"}>
          <nav className="container mx-auto flex flex-col gap-1">
            {currencySelector && <div className="px-3 py-2 flex items-center justify-between"><span className="text-sm text-muted-foreground">Display currency</span>{currencySelector}</div>}
            <Link href="/rooms" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-3 text-sm font-medium hover:bg-muted">Rooms &amp; Suites</Link>
            <Link href="/contact" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-3 text-sm font-medium hover:bg-muted">Contact us</Link>
            {isAuthenticated ? <>
              <Link href="/dashboard" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-3 text-sm font-medium hover:bg-muted">My Bookings</Link>
              <Link href="/profile" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-3 text-sm font-medium hover:bg-muted">My Profile</Link>
              {user?.role === "admin" && user?.portal === "admin" && <Link href="/admin" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-3 text-sm font-semibold text-amber-700 hover:bg-muted">Admin Panel</Link>}
              <div className="mt-2 border-t border-border pt-3">
                <p className="px-3 pb-2 text-xs text-muted-foreground">Signed in as {user?.name}</p>
                <Button variant="outline" className="w-full" onClick={handleLogout}>Log out</Button>
              </div>
            </> : <div className="grid grid-cols-2 gap-2 pt-2">
              <Button variant="outline" asChild><Link href="/login" onClick={() => setMobileMenuOpen(false)}>Login</Link></Button>
              <Button asChild><Link href="/register" onClick={() => setMobileMenuOpen(false)}>Register</Link></Button>
            </div>}
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {children}
      </main>

      <footer className="border-t border-border bg-card mt-auto">
        <div className="container mx-auto px-4 py-10">
          <div className="flex flex-col gap-7 md:flex-row md:items-start md:justify-between">
            <div>
              <span className="font-serif text-xl font-bold text-primary block mb-2">Grand Palais</span>
              <p className="text-sm text-muted-foreground max-w-xs">A boutique luxury experience. Unwind, relax, and enjoy the perfect stay.</p>
              <Link href="/contact" className="mt-4 inline-flex rounded-full border border-border px-4 py-2 text-sm font-medium text-primary hover:bg-muted">Contact us</Link>
            </div>
            <div className="w-full max-w-md">
              <button type="button" onClick={() => setFooterMapOpen(open => !open)} aria-expanded={footerMapOpen} className="flex w-full items-center justify-between gap-4 rounded-xl border border-border bg-background px-4 py-3 text-left transition-colors hover:bg-muted">
                <span className="flex min-w-0 items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><MapPin className="h-4 w-4" /></span><span className="min-w-0"><span className="block text-sm font-semibold text-primary">Find us on Google Maps</span><span className="block truncate text-xs text-muted-foreground">{mapAddress || "View the hotel location and directions"}</span></span></span>
                {footerMapOpen ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
              </button>
              {footerMapOpen && <div className="mt-3 overflow-hidden rounded-xl border border-border bg-background">{footerMapEmbed ? <iframe title="Hotel location on Google Maps" src={footerMapEmbed} className="h-56 w-full" loading="lazy" referrerPolicy="no-referrer-when-downgrade" /> : <p className="p-4 text-sm text-muted-foreground">The hotel location will appear here after the administrator adds its address or map coordinates.</p>}{footerMapQuery && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(footerMapQuery)}`} target="_blank" rel="noreferrer" className="block px-4 py-3 text-sm font-medium text-primary hover:underline">Open directions in Google Maps</a>}</div>}
            </div>
          </div>
          <div className="mt-8 border-t border-border pt-5 text-center text-xs text-muted-foreground">&copy; {new Date().getFullYear()} Grand Palais Hotel. All rights reserved.</div>
        </div>
      </footer>
    </div>
  );
}
