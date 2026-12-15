import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useLocation } from "wouter";
import { motion } from "framer-motion";
import { Eye, EyeOff, LogIn } from "lucide-react";

import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

const loginSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

type LoginForm = z.infer<typeof loginSchema>;

export default function Login({ adminMode = false }: { adminMode?: boolean }) {
  const { login } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const requestedReturnTo = new URLSearchParams(window.location.search).get("returnTo");
  const returnTo = requestedReturnTo && requestedReturnTo.startsWith("/") && !requestedReturnTo.startsWith("//") && !requestedReturnTo.startsWith("/admin")
    ? requestedReturnTo : null;

  const { register, handleSubmit, formState: { errors } } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginForm) => {
    setIsLoading(true);
    try {
      const result = await api.login(data.email, data.password, adminMode ? 'admin' : 'customer');
      if (adminMode && result.user.role !== "admin") throw new Error("This sign-in page is for hotel administrators only.");
      login(result.token, result.user);
      toast({ title: "Welcome back!", description: `Good to see you, ${result.user.name}.` });
      setLocation(adminMode ? "/admin" : (returnTo || "/dashboard"));
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Login failed",
        description: err.message || "Invalid email or password.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-background">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="w-full max-w-md"
      >
        <div className="text-center mb-8">
          <Link href="/" className="inline-block font-serif text-3xl font-bold text-primary mb-2">
            Grand Palais
          </Link>
          <p className="text-muted-foreground text-sm">{adminMode ? "Secure hotel administration" : "Your stay, your way."}</p>
        </div>

        <Card className="border-border/50 shadow-lg">
          <CardHeader className="pb-4">
            <CardTitle className="font-serif text-2xl text-primary">{adminMode ? "Administrator sign in" : "Sign In"}</CardTitle>
            <CardDescription>
              {adminMode ? "Sign in with your authorised administrator account to manage Grand Palais." : "Welcome back. Enter your credentials to access your account."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="email" className="text-sm font-medium">Email Address</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  data-testid="input-email"
                  className="h-11"
                  {...register("email")}
                />
                {errors.email && (
                  <p className="text-destructive text-xs mt-1">{errors.email.message}</p>
                )}
              </div>

              <div className="flex justify-end -mb-3">
                <Link href={adminMode ? "/admin/forgot-password" : "/forgot-password"} className="text-xs font-medium text-primary hover:underline">Forgot password?</Link>
              </div>
              <div className="space-y-2">
                <Label htmlFor="password" className="text-sm font-medium">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    data-testid="input-password"
                    className="h-11 pr-10"
                    {...register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    data-testid="btn-toggle-password"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.password && (
                  <p className="text-destructive text-xs mt-1">{errors.password.message}</p>
                )}
              </div>

              <Button
                type="submit"
                className="w-full h-11 text-base font-semibold tracking-wide"
                disabled={isLoading}
                data-testid="btn-login-submit"
              >
                {isLoading ? (
                  <span className="flex items-center gap-2">
                    <span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                    Signing in...
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <LogIn className="h-4 w-4" />
                    Sign In
                  </span>
                )}
              </Button>
            </form>

            {!adminMode && <div className="mt-4">
              <Button type="button" variant="outline" className="w-full h-11" onClick={() => toast({ title: "Google sign-in is not connected yet", description: "The Google option is displayed as a setup placeholder. OAuth credentials are required before it can sign you in." })}>
                <span className="mr-2 font-bold text-lg">G</span> Continue with Google
              </Button>
            </div>}
            {!adminMode && <div className="mt-6 pt-6 border-t border-border text-center">
              <p className="text-sm text-muted-foreground">
                New to Grand Palais?{" "}
                <Link href={returnTo ? `/register?returnTo=${encodeURIComponent(returnTo)}` : "/register"} className="text-primary font-medium hover:underline" data-testid="link-register">
                  Create an account
                </Link>
              </p>
            </div>}
            {adminMode && <div className="mt-6 pt-5 border-t border-border text-center"><Link href="/login" className="text-sm text-primary hover:underline">Return to guest sign in</Link></div>}
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
