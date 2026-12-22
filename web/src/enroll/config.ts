/**
 * Flip to true only when the main crypto worker has the `unlock_prf` handler. While false the UI neither offers to turn
 * passkey unlock on nor offers it at unlock, so a person is never given a remembered-browser factor that nothing can use.
 */
export const PRF_UNLOCK_WIRED = false;
