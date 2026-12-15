import { useQuery } from "@tanstack/react-query";
import { Mail, Phone, MapPin } from "lucide-react";
import { api } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function Contact() {
  const { data: settings, isLoading } = useQuery({ queryKey: ["site-settings"], queryFn: api.getSiteSettings });
  const email = settings?.public_contact_email || "";
  const phone = settings?.public_contact_phone || "";
  const address = settings?.public_contact_address || "";
  const latitude = settings?.public_contact_latitude || "";
  const longitude = settings?.public_contact_longitude || "";
  const hasCoordinates = latitude !== "" && longitude !== "" && Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude));
  const mapQuery = hasCoordinates ? `${latitude},${longitude}` : address;
  const mapEmbed = mapQuery ? `https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed` : "";
  const mapLink = mapQuery ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}` : "";

  return <div className="container mx-auto max-w-4xl px-4 py-12">
    <div className="mx-auto mb-10 max-w-2xl text-center">
      <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">We are here to help</p>
      <h1 className="mt-2 font-serif text-4xl md:text-5xl font-bold text-primary">Contact Us</h1>
      <p className="mt-4 text-muted-foreground">Contact the Grand Palais team for reservations, questions or assistance with your stay.</p>
    </div>
    <div className="grid gap-5 md:grid-cols-3">
      <Card className="border-border/60"><CardHeader><Mail className="h-6 w-6 text-primary" /><CardTitle className="font-serif text-lg">Email</CardTitle></CardHeader><CardContent>{isLoading ? "Loading..." : email ? <a className="break-all text-primary hover:underline" href={`mailto:${email}`}>{email}</a> : <span className="text-sm text-muted-foreground">Email contact details will be added soon.</span>}</CardContent></Card>
      <Card className="border-border/60"><CardHeader><Phone className="h-6 w-6 text-primary" /><CardTitle className="font-serif text-lg">Phone</CardTitle></CardHeader><CardContent>{isLoading ? "Loading..." : phone ? <a className="text-primary hover:underline" href={`tel:${phone.replace(/[^+\d]/, "")}`}>{phone}</a> : <span className="text-sm text-muted-foreground">Phone contact details will be added soon.</span>}</CardContent></Card>
      <Card className="border-border/60"><CardHeader><MapPin className="h-6 w-6 text-primary" /><CardTitle className="font-serif text-lg">Address & location</CardTitle></CardHeader><CardContent className="space-y-3">{isLoading ? "Loading..." : address || <span className="text-sm text-muted-foreground">Hotel address will be added soon.</span>}{hasCoordinates && <p className="text-xs text-muted-foreground">Coordinates: {latitude}, {longitude}</p>}{mapEmbed && <div className="overflow-hidden rounded-xl border border-border"><iframe title="Hotel location on Google Maps" src={mapEmbed} className="h-64 w-full" loading="lazy" referrerPolicy="no-referrer-when-downgrade" /></div>}{mapLink && <a href={mapLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">Open directions in Google Maps</a>}</CardContent></Card>
    </div>
  </div>;
}
