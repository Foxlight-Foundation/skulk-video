"""Skulk Video Studio: the MiniMax H3 capability child.

The child plans and renders audio-video clips through the host Skulk's
``/v1/videos`` job API, keeping every render in a durable operation journal
so a restart never replays a submission. It imports nothing from Skulk; the
node's catalog and fleet state are read over the API the operator already
runs, so model truth (modes, clip lengths, adapters, license) stays on the
model card.

For capability authors, the reusable part is the boundary: contracts and
lifecycle come from ``skulk_capability_sdk``; domain logic and HTTP adapters
belong to the capability. ``docs/capability-walkthrough.md`` follows a render
through that boundary. The SDK repository is private; its authoring interface
is separate from the host/owner implementation.

Studio is a trusted operator app with local durable state. It observes model
placement but never provisions the fleet. Its H3 rules, media store, UI and
retention policy are examples of application choices, not SDK requirements.
"""
