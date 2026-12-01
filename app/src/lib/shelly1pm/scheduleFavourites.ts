import {z} from 'zod';
import type {RestlessFalconClient} from '../restlessFalcon/restlessFalconClient';
import type {Shelly1PMDeviceName} from './types/shelly1PMDeviceName';

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const favouriteSchema = z.discriminatedUnion('kind', [
  z.object({
    version: z.literal(1),
    name: z.string().trim().min(1),
    kind: z.literal('recurring'),
    schedule: z.string().regex(/^([01]\d|2[0-3])[0-5]\d-[0-6]+-(on|off)$/),
  }),
  z.object({
    version: z.literal(1),
    name: z.string().trim().min(1),
    kind: z.literal('oneTime'),
    time: timeSchema,
    turnOn: z.boolean(),
  }),
]);

export type ScheduleFavourite = z.infer<typeof favouriteSchema>;
export type StoredScheduleFavourite = {key: string; favourite: ScheduleFavourite};
type StateClient = Pick<RestlessFalconClient, 'getStateKeys' | 'getStateEntry' | 'createStateEntry' | 'deleteStateEntry'>;

function namespace(deviceName: Shelly1PMDeviceName): string {
  return `shelly1pm-schedule-favourites-${deviceName}`;
}

export async function listScheduleFavourites(
  client: StateClient,
  deviceName: Shelly1PMDeviceName
): Promise<StoredScheduleFavourite[]> {
  const result: StoredScheduleFavourite[] = [];
  const pageSize = 100;
  for (let skip = 0; ; skip += pageSize) {
    const keys = await client.getStateKeys(namespace(deviceName), skip, pageSize);
    const entries = await Promise.all(keys.map(async ({key}) => {
      if (key === null) throw new Error('Favourite has no key');
      const entry = await client.getStateEntry(namespace(deviceName), key);
      if (entry.value === null) throw new Error(`Favourite ${key} has no value`);
      return {key, favourite: favouriteSchema.parse(JSON.parse(entry.value))};
    }));
    result.push(...entries);
    if (keys.length < pageSize) return result;
  }
}

export async function saveScheduleFavourite(
  client: StateClient,
  deviceName: Shelly1PMDeviceName,
  key: string,
  favourite: ScheduleFavourite
): Promise<void> {
  const value = favouriteSchema.parse(favourite);
  await client.createStateEntry(namespace(deviceName), key, JSON.stringify(value));
}

export async function deleteScheduleFavourite(
  client: StateClient,
  deviceName: Shelly1PMDeviceName,
  key: string
): Promise<void> {
  await client.deleteStateEntry(namespace(deviceName), key);
}
