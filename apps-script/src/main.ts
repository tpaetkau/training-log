/**
 * Entry point for the Apps Script bundle. esbuild wraps everything in `var TL = (...)()`,
 * and build.mjs adds a top-level function for each name in GLOBALS so Apps Script can find
 * triggers (onOpen, doPost) and menu callbacks. Add new globals in both places.
 */
export { doPost } from './api/gas';
export { onOpen, rotateApiToken, setupSheet, showApiToken } from './ui';
