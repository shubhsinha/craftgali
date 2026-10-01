/**
 * Session vocabulary shared by every runtime that touches the cookie: the API
 * that mints and verifies tokens, the web server that stores one, and the edge
 * middleware that checks one is present.
 */
export const SESSION_COOKIE = "cg_session";

export const SESSION_DAYS = 30;
