import { createApp } from './app.js';
import { BillingService } from './billing/billing.service.js';
import { DevicesService } from './gate/devices.service.js';
import { TrainingService } from './gate/training.service.js';
import { SystemService } from './system/system.service.js';
import { readEnv } from './env.js';

const app = await createApp(readEnv(process.env));
await app.listen(3000);
app.get(BillingService).start();
app.get(TrainingService).start();
app.get(DevicesService).start();
app.get(SystemService).start();
