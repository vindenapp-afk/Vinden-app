import { Webhook } from 'svix';
const wh = new Webhook('whsec_dGVzdC1zZWNyZXQtMzItYnl0ZXMtcGFkZGluZw==');
const sig = wh.sign('msg_123', new Date(), '{}');
console.log('Signature:', sig);
