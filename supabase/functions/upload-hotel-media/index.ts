const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const respond = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return respond({ error: "Administrator sign-in is required." }, 401);

    const verified = await fetch("https://grandpalais.vercel.app/api/auth/me", {
      headers: { Authorization: authorization, Accept: "application/json" },
    });
    if (!verified.ok) return respond({ error: "Your administrator session is invalid or expired." }, 401);
    const identity = await verified.json();
    if (!identity?.success || identity?.data?.role !== "admin") return respond({ error: "Administrator access is required." }, 403);

    const form = await req.formData();
    const file = form.get("file");
    const kind = String(form.get("kind") || "");
    const roomId = String(form.get("room_id") || "");
    if (!(file instanceof File)) return respond({ error: "Choose an image to upload." }, 400);
    if (!["room", "home"].includes(kind)) return respond({ error: "Invalid image destination." }, 400);
    let permissions = identity?.data?.admin_permissions || {};
    if (typeof permissions === "string") {
      try { permissions = JSON.parse(permissions); } catch { permissions = {}; }
    }
    const requiredPermission = kind === "home" ? "site.manage" : "rooms.manage";
    if (!permissions?.full_access && !permissions?.[requiredPermission]) {
      return respond({ error: "Your administrator account does not have permission to upload this image." }, 403);
    }
    if (file.size < 1 || file.size > 8 * 1024 * 1024) return respond({ error: "Images must be smaller than 8 MB." }, 413);
    const mimeTypes: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
    const extension = mimeTypes[file.type];
    if (!extension) return respond({ error: "Use a JPG, PNG or WebP image." }, 415);
    if (kind === "room" && !/^\d+$/.test(roomId)) return respond({ error: "A valid room ID is required." }, 400);

    const projectUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!projectUrl || !serviceKey) return respond({ error: "Media storage is not configured on the server." }, 500);

    const folder = kind === "home" ? "homepage" : `rooms/${roomId}`;
    const objectPath = `${folder}/${crypto.randomUUID()}.${extension}`;
    const upload = await fetch(`${projectUrl}/storage/v1/object/hotel-media/${objectPath}`, {
      method: "POST",
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": file.type, "x-upsert": "true" },
      body: file,
    });
    if (!upload.ok) {
      const detail = await upload.text();
      console.error("Storage upload failed", upload.status, detail.slice(0, 500));
      return respond({ error: "The image could not be saved. Please try again." }, 502);
    }

    const url = `${projectUrl}/storage/v1/object/public/hotel-media/${objectPath}`;
    return respond({ url, path: objectPath });
  } catch (error) {
    console.error("Hotel media upload error", error);
    return respond({ error: "Unexpected upload error. Please try again." }, 500);
  }
});
