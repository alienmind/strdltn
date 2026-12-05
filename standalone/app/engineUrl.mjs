// The engine page's address. The extension takes the port and the token from STRDLTN_ENGINE_URL (externalEngine in
// src/shared/remoteEngine.ts) and serves the page there; the token keeps other local pages from driving it.
import { randomBytes } from 'node:crypto';

export const ENGINE_PORT = 8801;

export const newEngineUrl = () => `http://127.0.0.1:${ENGINE_PORT}/${randomBytes(24).toString('base64url')}/`;
