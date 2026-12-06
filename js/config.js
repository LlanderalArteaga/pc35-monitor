export const CONFIG = Object.freeze({
  httpBaseUrl: 'https://q5jb2gm1x6.execute-api.us-east-1.amazonaws.com',
  websocketUrl: 'wss://425e3qj3pk.execute-api.us-east-1.amazonaws.com/test',
  refreshIntervalMs: 30_000,
  eventRefreshDebounceMs: 1_500,
  requestTimeoutMs: 12_000,
  pageSize: 20,
  messagePageSize: 50,
  maxRecentEvents: 40,
  reconnectBaseMs: 1_000,
  reconnectMaxMs: 30_000,
});
