import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import type {Shelly1PMDeviceName} from './types/shelly1PMDeviceName';
import {
  deleteScheduleFavourite,
  listScheduleFavourites,
  saveScheduleFavourite,
} from './scheduleFavourites.ts';

type StateClient = Parameters<typeof listScheduleFavourites>[0];
const device = 'OutdoorPowerOutlet' as Shelly1PMDeviceName;
const otherDevice = 'NumberLight' as Shelly1PMDeviceName;
const timestamp = '2026-01-01T00:00:00Z';

function fakeState() {
  const data = new Map<string, Map<string, string>>();
  const pages: number[] = [];
  const client: StateClient = {
    getStateKeys(namespace, skip = 0, take = 100) {
      pages.push(skip);
      const keys = [...(data.get(namespace)?.keys() ?? [])].slice(skip, skip + take);
      return Promise.resolve(keys.map((key) => ({key, createdAt: timestamp, updatedAt: timestamp})));
    },
    getStateEntry(namespace, key) {
      const value = data.get(namespace)?.get(key);
      if (value === undefined) return Promise.reject(new Error('Missing entry'));
      return Promise.resolve({namespace, key, value, createdAt: timestamp, updatedAt: timestamp});
    },
    createStateEntry(namespace, key, value) {
      const entries = data.get(namespace) ?? new Map<string, string>();
      entries.set(key, value);
      data.set(namespace, entries);
      return Promise.resolve({namespace, key, value, createdAt: timestamp, updatedAt: timestamp});
    },
    deleteStateEntry(namespace, key) {
      data.get(namespace)?.delete(key);
      return Promise.resolve();
    },
  };
  return {client, data, pages};
}

void test('saves, lists and deletes recurring and one-time favourites per device', async () => {
  const {client} = fakeState();
  const recurring = {version: 1, name: 'Evening', kind: 'recurring', schedule: '2000-01234-on'} as const;
  const oneTime = {version: 1, name: 'Late off', kind: 'oneTime', time: '23:30', turnOn: false} as const;
  await saveScheduleFavourite(client, device, 'first', recurring);
  await saveScheduleFavourite(client, device, 'second', oneTime);
  assert.deepEqual(await listScheduleFavourites(client, device), [
    {key: 'first', favourite: recurring},
    {key: 'second', favourite: oneTime},
  ]);
  assert.deepEqual(await listScheduleFavourites(client, otherDevice), []);
  await deleteScheduleFavourite(client, device, 'first');
  assert.deepEqual(await listScheduleFavourites(client, device), [{key: 'second', favourite: oneTime}]);
});

void test('loads all pages and rejects invalid stored entries', async () => {
  const {client, data, pages} = fakeState();
  for (let i = 0; i < 101; i++) {
    await saveScheduleFavourite(client, device, String(i), {
      version: 1, name: `Favourite ${i}`, kind: 'oneTime', time: '00:00', turnOn: true,
    });
  }
  assert.equal((await listScheduleFavourites(client, device)).length, 101);
  assert.deepEqual(pages, [0, 100]);
  data.get(`shelly1pm-schedule-favourites-${device}`)?.set('0', 'invalid JSON');
  await assert.rejects(listScheduleFavourites(client, device));
});

void test('rejects invalid favourites before writing', async () => {
  const {client, data} = fakeState();
  await assert.rejects(saveScheduleFavourite(client, device, 'bad', {
    version: 1, name: 'Invalid', kind: 'oneTime', time: '25:00', turnOn: false,
  }));
  assert.equal(data.size, 0);
});
