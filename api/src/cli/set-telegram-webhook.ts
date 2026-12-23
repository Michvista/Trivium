import { loadConfig } from '../config.js';
import { TelegramApi } from '../telegram/telegram-api.js';

/** Tells Telegram where to send updates. Run it once per bot, or when API_URL changes. */
const config = loadConfig(process.env);
await new TelegramApi(config).setWebhook();
console.log(`Telegram now sends updates to ${config.API_URL}/api/webhooks/telegram`);
