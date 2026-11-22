// Source-only switch. The legacy front/side flow is retained for a future
// restore, but must not be enabled by route parameters or user settings.
export const ENABLE_LEGACY_BODY_SCAN: boolean = false;
export const BODY_SCAN_FLOW_NAME = ENABLE_LEGACY_BODY_SCAN ? 'AI Body Scan Legacy' : 'AI Body Scan 360';
