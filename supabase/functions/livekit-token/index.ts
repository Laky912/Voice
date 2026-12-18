import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import { AccessToken } from "npm:livekit-server-sdk@2.20.2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers: cors });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return Response.json({ error: "Missing authorization" }, { status: 401, headers: cors });

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return Response.json({ error: "Unauthorized" }, { status: 401, headers: cors });

    const { roomId } = await req.json();
    if (typeof roomId !== "string") return Response.json({ error: "roomId is required" }, { status: 400, headers: cors });

    const { data: membership, error: membershipError } = await supabase
      .from("call_members")
      .select("room_id, call_rooms!inner(room_key)")
      .eq("room_id", roomId)
      .eq("user_id", user.id)
      .eq("status", "joined")
      .maybeSingle();

    if (membershipError || !membership) {
      return Response.json({ error: "You are not an active member of this call" }, { status: 403, headers: cors });
    }

    const apiKey = Deno.env.get("LIVEKIT_API_KEY");
    const apiSecret = Deno.env.get("LIVEKIT_API_SECRET");
    const livekitUrl = Deno.env.get("LIVEKIT_URL");
    if (!apiKey || !apiSecret || !livekitUrl) {
      return Response.json({ error: "LiveKit is not configured yet" }, { status: 503, headers: cors });
    }

    const roomKey = (membership.call_rooms as unknown as { room_key: string }).room_key;
    const token = new AccessToken(apiKey, apiSecret, {
      identity: user.id,
      name: String(user.user_metadata?.nickname ?? "VOICE user"),
      ttl: "1h",
    });
    token.addGrant({
      roomJoin: true,
      room: roomKey,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    return Response.json({ token: await token.toJwt(), url: livekitUrl }, { headers: cors });
  } catch (error) {
    console.error("livekit-token error", error);
    return Response.json({ error: "Unable to create call token" }, { status: 500, headers: cors });
  }
});
