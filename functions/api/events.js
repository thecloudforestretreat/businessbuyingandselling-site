import { body, clean, id, json, requireBinding, cors } from "../_lib/http.js";

const ALLOWED = new Set([
  "page_view_enhanced", "listing_click", "listing_inquiry", "listing_filter",
  "form_start", "calculator_submit", "email_click", "phone_click",
  "private_access_requested"
]);

export async function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: { ...cors(request), "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type" } });
}

export async function onRequestPost(context) {
  const missing = requireBinding(context.env, "DB");
  if (missing) return missing;
  try {
    const data = await body(context.request);
    const eventName = clean(data.event_name, 64);
    if (eventName === "qa_seller_desktop" || eventName === "qa_seller_mobile" ||
        (eventName === "calculator_submit" && data.page_path === "/seller-financing-calculator/" && data.metadata?.event_id)) {
      return await saveCalculation(context, data, eventName);
    }
    if (!ALLOWED.has(eventName)) return json({ ok: false, error: "unsupported-event" }, 400, cors(context.request));
    const metadata = data.metadata && typeof data.metadata === "object" ? data.metadata : {};
    await context.env.DB.prepare(`INSERT INTO activity_events
      (event_name, listing_id, page_path, session_id, source, medium, campaign, metadata_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(eventName, id(data.listing_id) || null, clean(data.page_path, 500), clean(data.session_id, 80), clean(data.source, 120), clean(data.medium, 120), clean(data.campaign, 120), JSON.stringify(metadata).slice(0, 4000))
      .run();
    return json({ ok: true }, 201, cors(context.request));
  } catch (error) {
    return json({ ok: false, error: "event-write-failed" }, 500, cors(context.request));
  }
}

// Keep old clients on the original route. New calculation retries share one receipt.
async function saveCalculation({env, request}, data, name) {
  const headers = cors(request);
  const qa = name !== "calculator_submit";
  const meta = data.metadata || {};
  const key = meta.event_id;
  const path = "/seller-financing-calculator/";
  if (data.page_path !== path || meta.calculator_id !== "seller_financing" ||
      meta.qa_test !== Number(qa) || typeof key !== "string" ||
      !/^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/.test(key)) {
    return json({ok:false, error:"invalid-calculation"}, 400, headers);
  }
  const info = {
    event_id: key, calculator_id: "seller_financing", page_type: "tool_page",
    event_label: "Calculate seller financing", event_section: "calculator", qa_test: Number(qa),
    tag_state: ["pending","loaded","unavailable"].includes(meta.tag_state) ? meta.tag_state : "unknown"
  };
  // One atomic statement covers duplicate beacons during a keepalive retry.
  const row = await env.DB.prepare(`INSERT INTO activity_events
    (event_name, page_path, session_id, source, medium, campaign, metadata_json)
    SELECT ?, ?, ?, ?, ?, ?, ?
    WHERE NOT EXISTS (SELECT 1 FROM activity_events WHERE created_at >= datetime('now','-1 day')
      AND page_path = ? AND event_name = ? AND json_valid(metadata_json)
      AND json_extract(metadata_json, '$.event_id') = ?)`)
    .bind(name, path, qa ? "" : clean(data.session_id, 80), qa ? "" : clean(data.source, 120),
      qa ? "" : clean(data.medium, 120), qa ? "" : clean(data.campaign, 120),
      JSON.stringify(info), path, name, key).run();
  return json({ok:true, event_id:key, duplicate:row.meta.changes === 0}, row.meta.changes ? 201 : 200, headers);
}
