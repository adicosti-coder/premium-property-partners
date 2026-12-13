import { useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabaseClient";
import { useAdminRole } from "@/hooks/useAdminRole";
import AdminMFAGuard from "@/components/admin/AdminMFAGuard";

/**
 * Wraps standalone admin routes. Administrators must pass the e-mail verification code
 * before the page mounts (the database refuses owner data without it); everyone else
 * falls through to the page's own "restricted area" screen.
 */
export default function AdminMfaRoute({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const { isAdmin, isLoading } = useAdminRole(user);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (!ready || (user && isLoading)) return null;
  if (!isAdmin) return <>{children}</>;
  return <AdminMFAGuard>{children}</AdminMFAGuard>;
}
