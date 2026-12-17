import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "./use-session";

export type Profile = {
  id: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  banner_url: string | null;
  theme: string | null;
  player_code: string | null;
};

/** Perfil de alguém (o seu, se id não for passado). Funciona mesmo se as colunas novas ainda não existirem. */
export function useProfile(id?: string) {
  const { session } = useSession();
  const uid = id ?? session?.user.id;
  return useQuery({
    queryKey: ["profile", uid],
    enabled: !!uid,
    queryFn: async (): Promise<Profile | null> => {
      const full = await supabase
        .from("profiles")
        .select("id, display_name, bio, avatar_url, banner_url, theme, player_code")
        .eq("id", uid!)
        .maybeSingle();
      if (!full.error) return full.data as Profile | null;
      if (!/column|schema cache/i.test(full.error.message)) throw full.error;
      const basic = await supabase
        .from("profiles")
        .select("id, display_name")
        .eq("id", uid!)
        .maybeSingle();
      if (basic.error) throw basic.error;
      return basic.data
        ? {
            ...basic.data,
            bio: null,
            avatar_url: null,
            banner_url: null,
            theme: null,
            player_code: null,
          }
        : null;
    },
  });
}
