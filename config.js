// Set these from the printgo-backend stack outputs (ApiUrl, WsUrl) after `sam deploy`.
window.PRINTGO_CONFIG = {
  apiUrl: 'https://YOUR_API_ID.execute-api.ap-south-1.amazonaws.com/prod',
  wsUrl: 'wss://YOUR_WS_ID.execute-api.ap-south-1.amazonaws.com/prod',
  // Where shops download the Windows app (GitHub release of printgo-agent).
  agentDownloadUrl: 'https://github.com/Siddiq3/printgo-agent/releases/latest',
  supportPhone: '',
  supportEmail: 'support@printgo.in',
};
