import { FormEvent, useState } from "react";
import { Link, useLocation } from "wouter";
import { KeyRound } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function ResetPassword({ adminMode = false }: { adminMode?: boolean }) {
  const [, setLocation] = useLocation();
  const token = new URLSearchParams(window.location.hash.slice(1)).get("token") || new URLSearchParams(window.location.search).get("token") || "";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (password.length < 10 || password.length > 72) {
      setError("Use a password between 10 and 72 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setIsLoading(true);
    try {
      if (adminMode) await api.resetAdminPassword(token, password);
      else await api.resetPassword(token, password);
      setComplete(true);
    } catch (err: any) {
      setError(err.message || "This reset link is invalid or has expired. Request a new one.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 bg-background">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link href="/" className="inline-block font-serif text-3xl font-bold text-primary mb-2">Grand Palais</Link>
          <p className="text-muted-foreground text-sm">{adminMode ? "Administrator account security" : "Secure account recovery"}</p>
        </div>
        <Card className="border-border/50 shadow-lg">
          <CardHeader>
            <CardTitle className="font-serif text-2xl text-primary">{complete ? (adminMode ? "Administrator password updated" : "Password updated") : (adminMode ? "Set a new administrator password" : "Choose a new password")}</CardTitle>
            <CardDescription>{complete ? (adminMode ? "Your Grand Palais administrator password has been changed successfully." : "Your Grand Palais password has been changed successfully.") : (adminMode ? "Create a new password for the administrator account. Reset links expire after 30 minutes and can only be used once." : "Create a new password for your account. Reset links expire after 30 minutes and can only be used once.")}</CardDescription>
          </CardHeader>
          <CardContent>
            {complete ? (
              <Button className="w-full h-11" onClick={() => setLocation(adminMode ? "/admin/login" : "/login")}>Continue to sign in</Button>
            ) : !token ? (
              <div className="space-y-4">
                <p className="text-sm text-destructive">This reset link is missing or invalid.</p>
                <Button className="w-full" onClick={() => setLocation(adminMode ? "/admin/forgot-password" : "/forgot-password")}>Request a new link</Button>
              </div>
            ) : (
              <form onSubmit={onSubmit} className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="new-password">New password</Label>
                  <Input id="new-password" type="password" autoComplete="new-password" required minLength={10} maxLength={72} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 10 characters" className="h-11" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm-password">Confirm new password</Label>
                  <Input id="confirm-password" type="password" autoComplete="new-password" required minLength={10} maxLength={72} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter the password again" className="h-11" />
                </div>
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <Button type="submit" className="w-full h-11" disabled={isLoading}>
                  {isLoading ? "Updating..." : <><KeyRound className="h-4 w-4 mr-2" /> Update password</>}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
