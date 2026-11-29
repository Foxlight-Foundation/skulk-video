// GENERATED from schemas/video-studio-settings-v1.json by tools/generate-api-types.ts; do not edit.

/**
 * Ordinary configuration of the studio node; no secrets live here.
 */
export interface StudioSettings {
  /**
   * Link to the render host's ComfyUI page for the comfy surface, when the operator has one; the engine binds loopback on the render host, so the link opens only from a browser there or through the operator's own tunnel. Unset leaves the surface not ready.
   */
  comfy_url?: string | null;
  /**
   * Video model card the studio renders on when a request names none; unset selects a ready supported video card, else the first available card.
   */
  default_model?: string | null;
  /**
   * Finished clips kept on this host; older ones are removed.
   */
  keep_renders?: number;
  /**
   * Where the Studio page can be opened from. `fabric` serves it to the host's tailnet: on the Tailscale address Skulk gives the host, and on 127.0.0.1, for callers on the tailnet or the host only. On a host Skulk gives no such address, it serves every interface and links the host's tailnet address, else its LAN address, as Skulk reports them. `loopback` serves it on 127.0.0.1 for a browser on the host only; any other value is a host name or IPv4 address to serve on every interface and link as given.
   */
  page_reach?: string;
  /**
   * Chat model card that rewrites prompts; unset means the first text-generation card the fleet holds ready.
   */
  refine_model?: string | null;
  /**
   * Wall-clock bound for one prompt refinement.
   */
  refine_timeout_seconds?: number;
  /**
   * Wall-clock bound for one render before the studio cancels it. The default is the longest the release allows.
   */
  render_timeout_seconds?: number;
  /**
   * Base URL of the Skulk API this studio drives, scheme and host only. The default is the node the capability is installed beside.
   */
  skulk_api_url?: string;
}
