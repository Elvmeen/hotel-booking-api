import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export default function Profile() {
  const { user, isAuthenticated, isLoading, updateUser } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [phone, setPhone] = useState(user?.phone || "");

  useEffect(() => {
    if (user) {
      setName(user.name || "");
      setEmail(user.email || "");
      setPhone(user.phone || "");
    }
  }, [user?.id]);

  const mutation = useMutation({
    mutationFn: () => api.updateMyProfile({ name: name.trim(), email: email.trim(), phone: phone.trim() }),
    onSuccess: updated => {
      updateUser(updated);
      toast({ title: "Profile updated", description: "Your contact details have been saved." });
    },
    onError: (error: any) => toast({ variant: "destructive", title: "Could not update profile", description: error.message })
  });

  if (!isLoading && !isAuthenticated) {
    setLocation("/login");
    return null;
  }

  return <div className="container mx-auto max-w-3xl px-4 py-12">
    <div className="mb-8">
      <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Your account</p>
      <h1 className="mt-2 font-serif text-4xl font-bold text-primary">My Profile</h1>
      <p className="mt-2 text-muted-foreground">Keep your name and contact information up to date for reservations and hotel updates.</p>
    </div>
    <Card className="border-border/60 shadow-sm">
      <CardHeader><CardTitle className="font-serif text-xl text-primary">Personal information</CardTitle></CardHeader>
      <CardContent>
        <form className="space-y-5" onSubmit={event => { event.preventDefault(); mutation.mutate(); }}>
          <div className="space-y-2"><label htmlFor="profile-name" className="text-sm font-medium">Full name</label><Input id="profile-name" autoComplete="name" value={name} onChange={event => setName(event.target.value)} required maxLength={100} /></div>
          <div className="space-y-2"><label htmlFor="profile-email" className="text-sm font-medium">Email address</label><Input id="profile-email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required maxLength={190} /></div>
          <div className="space-y-2"><label htmlFor="profile-phone" className="text-sm font-medium">Phone number</label><Input id="profile-phone" type="tel" autoComplete="tel" value={phone} onChange={event => setPhone(event.target.value)} maxLength={30} placeholder="+234..." /></div>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Saving..." : "Save changes"}</Button>
            <Button type="button" variant="outline" onClick={() => setLocation("/dashboard")}>Back to my bookings</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  </div>;
}
