import { Webhook } from 'svix';
const wh = new Webhook('whsec_dGVzdC1zZWNyZXQtMzItYnl0ZXMtcGFkZGluZw==');
console.log(wh.sign.toString());
