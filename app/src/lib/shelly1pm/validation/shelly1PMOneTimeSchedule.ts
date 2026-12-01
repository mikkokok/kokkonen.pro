import {z} from 'zod';

export const shelly1PMOneTimeScheduleSchema = z.object({
  id: z.string(),
  deviceName: z.union([z.literal(0), z.literal(1)]),
  executeAt: z.string(),
  turnOn: z.boolean(),
  executedAt: z.string().nullable(),
});

export type Shelly1PMOneTimeSchedule = z.infer<typeof shelly1PMOneTimeScheduleSchema>;
