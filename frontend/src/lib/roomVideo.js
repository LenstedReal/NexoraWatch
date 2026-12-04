// 1.9.0: a room nobody has chosen a video for shows Nexora Watch's own YouTube video ("Bu oda bir video bekliyor").
// The server marks it `default: true`; it waits paused until the host starts it, then plays in sync for everyone,
// and the first video anyone chooses replaces it. Everywhere the room asks "is something chosen?" it counts as nothing.
export const isWelcome = (video) => !!video && video.default === true;

/** The video someone chose, or null (no video, or only the welcome video). */
export const chosenVideo = (video) => (video && !isWelcome(video) ? video : null);
