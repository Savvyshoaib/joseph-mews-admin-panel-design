/**
 * Master switch: all admin screens use local mock data (no live HTTP).
 * Set to false only when re-wiring the real JM Backend.
 */
export const USE_MOCK_DATA = true;

/** @deprecated Alias — prefer USE_MOCK_DATA */
export const USE_MOCK_INVENTORY = USE_MOCK_DATA;
