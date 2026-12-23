import { loadConfig } from '../config.js';
import { FakeWorld } from './world.js';

const config = loadConfig(process.env);
const world = new FakeWorld({
  apiUrl: `http://localhost:${config.PORT}`,
  bachsWebhookSecret: config.BACHS_WEBHOOK_SECRET,
  telegramBotToken: config.TELEGRAM_BOT_TOKEN,
  telegramWebhookSecret: config.TELEGRAM_WEBHOOK_SECRET,
});
console.log(`Fake Bachs, Telegram and Resend on ${await world.start(Number(process.env.FAKES_PORT ?? 4010))}`);
