import React, { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Shield, Eye, EyeOff, AlertCircle, Info } from "lucide-react";
import { useForm } from "react-hook-form";
import { useNavigate, useLocation } from "react-router-dom";
import { toast } from "@/components/ui/sonner";
import Cookies from "js-cookie";

import {
  adminLogin,
  adminVerifyOtp,
  adminResendOtp,
} from "@/services/authService";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";

const loginSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

type LoginForm = z.infer<typeof loginSchema>;
const RESEND_COOLDOWN = 30;

const Login: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const [showPassword, setShowPassword] = useState(false);
  const [otpOpen, setOtpOpen] = useState(false);
  const [adminId, setAdminId] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [resendSecs, setResendSecs] = useState(RESEND_COOLDOWN);

  // Professional inline alerts
  const [blockedMsg, setBlockedMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const form = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  // cooldown timer
  useEffect(() => {
    if (!otpOpen) return;
    setResendSecs(RESEND_COOLDOWN);
  }, [otpOpen]);

  useEffect(() => {
    if (!otpOpen || resendSecs <= 0) return;
    const t = setInterval(() => setResendSecs((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [otpOpen, resendSecs]);

  // Step 1: password submit
  const onSubmit = async (data: LoginForm) => {
    setBlockedMsg(null);
    setInfoMsg(null);
    try {
      const resp = await adminLogin(data);
      // expected: { otpRequired: true, adminId, message }
      if (resp?.data?.otpRequired && resp?.data?.adminId) {
        setAdminId(resp.data.adminId);
        setOtp(""); // reset OTP
        setOtpOpen(true); // open OTP modal
        setInfoMsg("A verification code has been sent to your email.");
      } else if (resp?.data?.token) {
        // fallback (if server ever returns token immediately)
        Cookies.set("token", resp.data.token, { expires: 1, path: "/" });
        toast.success("Login successful!");
        const from = (location.state as any)?.from?.pathname || "/dashboard";
        navigate(from, { replace: true });
      } else {
        setOtpOpen(true);
        setInfoMsg("Check your email for the verification code.");
      }
    } catch (error: any) {
      const msg =
        error?.response?.data?.message || "Login failed. Please try again.";
      if (error?.response?.status === 403) {
        setBlockedMsg(
          msg || "Your account is blocked. Please contact support."
        );
      } else {
        setBlockedMsg(null);
        setInfoMsg(msg);
      }
      toast.error(msg);
    }
  };

  // Step 2: verify OTP
  const handleVerify = async () => {
    if (!adminId) {
      toast.error("Session expired. Please log in again.");
      setOtpOpen(false);
      return;
    }
    if (otp.length !== 6) {
      toast.error("Please enter the 6-digit code.");
      return;
    }
    try {
      const resp = await adminVerifyOtp({ adminId, code: otp });
      const { token } = resp?.data || {};
      if (!token) {
        toast.error("Unexpected response. Try again.");
        return;
      }
      Cookies.set("token", token, { expires: 1, path: "/" });
      toast.success("Login successful!");
      setOtpOpen(false);
      const from = (location.state as any)?.from?.pathname || "/dashboard";
      navigate(from, { replace: true });
    } catch (error: any) {
      const msg =
        error?.response?.data?.message || "Invalid code. Please try again.";
      toast.error(msg);
    }
  };

  const handleResend = async () => {
    if (!adminId) return;
    try {
      await adminResendOtp({ adminId });
      toast.success("A new code has been sent.");
      setResendSecs(RESEND_COOLDOWN);
    } catch (error: any) {
      const msg =
        error?.response?.data?.message || "Could not resend code. Try again.";
      toast.error(msg);
    }
  };

  return (
    <>
      {/* Background image with subtle black overlay and shadow */}
      <div
        className="min-h-screen flex items-center justify-center bg-cover bg-center relative p-4"
        style={{
          backgroundImage: "url('/background.jpg')",
          boxShadow: "inset 0 0 0 1000px rgba(0,0,0,0.55)",
        }}
      >
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <div className="flex justify-center mb-4">
              {/* Logo Here */}
              <img
                src="/logo.png"
                alt="SecureShield Logo"
                className="h-20 w-auto filter drop-shadow-md brightness-110"
              />
            </div>
            <CardTitle className="text-2xl">SecureShield Login</CardTitle>
            <p className="text-muted-foreground">
              Access your security management dashboard
            </p>
          </CardHeader>

          <CardContent>
            {/* Alerts */}
            {blockedMsg && (
              <Alert variant="destructive" className="mb-4">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Account blocked</AlertTitle>
                <AlertDescription>{blockedMsg}</AlertDescription>
              </Alert>
            )}
            {infoMsg && !blockedMsg && (
              <Alert className="mb-4">
                <Info className="h-4 w-4" />
                <AlertTitle>Notice</AlertTitle>
                <AlertDescription>{infoMsg}</AlertDescription>
              </Alert>
            )}

            {/* Login form (disabled when OTP modal open) */}
            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-4"
                aria-disabled={otpOpen}
              >
                <fieldset
                  disabled={otpOpen}
                  className={otpOpen ? "opacity-50 pointer-events-none" : ""}
                >
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email</FormLabel>
                        <FormControl>
                          <Input
                            type="email"
                            placeholder="Enter your email"
                            autoComplete="email"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Password</FormLabel>
                        <FormControl>
                          <div className="relative">
                            <Input
                              type={showPassword ? "text" : "password"}
                              placeholder="Enter your password"
                              autoComplete="current-password"
                              {...field}
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                              onClick={() => setShowPassword((s) => !s)}
                              aria-label={
                                showPassword ? "Hide password" : "Show password"
                              }
                            >
                              {showPassword ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </Button>
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <Button
                    type="submit"
                    disabled={form.formState.isSubmitting}
                    className="w-full mt-4"
                  >
                    {form.formState.isSubmitting ? "Signing in..." : "Sign In"}
                  </Button>
                </fieldset>
              </form>
            </Form>
          </CardContent>
        </Card>
      </div>

      {/* OTP Modal */}
      <Dialog open={otpOpen} onOpenChange={(open) => setOtpOpen(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Verify your identity</DialogTitle>
            <DialogDescription>
              Enter the 6-digit code we sent to your email. This code expires in
              10 minutes.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col items-center gap-4">
            {/* 6-box OTP input */}
            <InputOTP
              maxLength={6}
              value={otp}
              onChange={(v) => setOtp(v.replace(/\D/g, "").slice(0, 6))}
              autoFocus
            >
              <InputOTPGroup>
                <InputOTPSlot index={0} />
                <InputOTPSlot index={1} />
                <InputOTPSlot index={2} />
              </InputOTPGroup>
              <InputOTPSeparator />
              <InputOTPGroup>
                <InputOTPSlot index={3} />
                <InputOTPSlot index={4} />
                <InputOTPSlot index={5} />
              </InputOTPGroup>
            </InputOTP>

            <Button
              className="w-full"
              onClick={handleVerify}
              disabled={otp.length !== 6}
            >
              Verify & Continue
            </Button>

            <div className="flex items-center justify-between w-full text-sm text-muted-foreground">
              <span>Didn’t get the code?</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResend}
                disabled={resendSecs > 0}
              >
                {resendSecs > 0 ? `Resend in ${resendSecs}s` : "Resend code"}
              </Button>
            </div>

            <Button
              variant="link"
              onClick={() => {
                // close modal, allow retry
                setOtp("");
                setOtpOpen(false);
              }}
            >
              Back to login
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default Login;
