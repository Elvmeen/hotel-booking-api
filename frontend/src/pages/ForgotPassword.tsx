import { FormEvent, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, Mail } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function ForgotPassword({ adminMode = false }: { adminMode?: boolean }) {
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setIsLoading(true);
    try {
      if (adminMode) await api.requestAdminPasswordReset(email.trim());
      else await api.requestPasswordReset(email.trim());
      setSubmitted(true);
    } catch (err: any) {
      setError(err.message || "We could not process your request. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 bg-background">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link href="/" className="inline-block font-serif text-3xl font-bold text-primary mb-2">Grand Palais</Link>
          <p className="text-muted-foreground text-sm">{adminMode ? "Administrator account recovery" : "Secure account recovery"}</p>
        </div>
        <Card className="border-border/50 shadow-lg">
          <CardHeader>
            <CardTitle className="font-serif text-2xl text-primary">{adminMode ? "Reset administrator password" : "Forgot your password?"}</CardTitle>
            <CardDescription>{adminMode ? "Enter the administrator email address. We will send a secure administrator reset link if the account exists." : "Enter the email address linked to your Grand Palais account. We will send a secure reset link if the account exists."}</CardDescription>
          </CardHeader>
          <CardContent>
            {submitted ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm text-foreground">
                  If an active {adminMode ? "administrator" : "customer"} account uses <strong>{email}</strong>, a password reset link will be sent shortly. Check your inbox and spam folder.
                </div>
                <Button variant="outline" className="w-full" onClick={() => setSubmitted(false)}>Try another email</Button>
              </div>
            ) : (
              <form onSubmit={onSubmit} className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="recovery-email">Email address</Label>
                  <Input id="recovery-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="h-11" />
                </div>
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <Button type="submit" className="w-full h-11" disabled={isLoading}>
                  {isLoading ? "Sending..." : <><Mail className="h-4 w-4 mr-2" /> Send reset link</>}
                </Button>
              </form>
            )}
            <div className="mt-6 pt-5 border-t border-border text-center">
              <Link href={adminMode ? "/admin/login" : "/login"} className="inline-flex items-center gap-2 text-sm text-primary hover:underline"><ArrowLeft className="h-4 w-4" /> Back to sign in</Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
