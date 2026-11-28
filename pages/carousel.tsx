import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import Head from "next/head";
import dynamic from "next/dynamic";
import { createClient } from "@/lib/supabase-browser";
import UserProfile from "@/components/UserProfile";

const CarouselBuilder = dynamic(() => import("@/components/Carousel/CarouselBuilder"), { ssr: false });

export default function CarouselPage() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const currentUserRef = useRef<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) { router.replace("/login"); return; }
      setUserId(user.id);
      setUserEmail(user.email ?? null);
      currentUserRef.current = user.id;
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (currentUserRef.current && currentUserRef.current !== session?.user.id)) {
        router.replace("/login");
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#0f0f0f]">
        <div className="text-[#555] text-sm">Loading…</div>
      </div>
    );
  }

  return (
    <>
      <Head>
        <title>Carousel Builder — ClipMemeEditor</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div className="flex flex-col h-screen overflow-hidden bg-[#0f0f0f]">
        {/* Top bar — same style as editor */}
        <div className="flex items-center gap-3 px-4 py-2 border-b border-[#1a1a1a] shrink-0">
          <div className="text-base font-black text-white tracking-tight">
            Clip<span className="text-[#ff4444]">MemeEditor</span>
          </div>
          <div className="flex gap-2 ml-4" role="tablist" aria-label="Workspace">
            <button role="tab" aria-selected={false} onClick={() => router.push("/")}
              className="px-3 py-1.5 text-xs rounded border border-[#333] text-[#999]">
              Editor
            </button>
            <button role="tab" aria-selected={false} onClick={() => router.push("/?workspace=schedule")}
              className="px-3 py-1.5 text-xs rounded border border-[#333] text-[#999]">
              Schedule Workspace
            </button>
            <button role="tab" aria-selected={true}
              className="px-3 py-1.5 text-xs rounded border border-[#ff4444] text-white">
              Carousel
            </button>
          </div>
          <div className="flex-1" />
          {userId && (
            <UserProfile key={userId} userId={userId} email={userEmail ?? ""}
              onSignOut={async () => {
                const { error } = await createClient().auth.signOut();
                if (error) { alert("Could not sign out. Please try again."); return; }
                router.replace("/login");
              }}
            />
          )}
        </div>

        {userId && (
          <div className="flex-1 overflow-hidden">
            <CarouselBuilder userId={userId} />
          </div>
        )}
      </div>
    </>
  );
}
