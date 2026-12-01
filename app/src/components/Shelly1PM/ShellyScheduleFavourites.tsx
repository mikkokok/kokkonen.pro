import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {backendUrl} from '../../config/config';
import {devLog} from '../../lib/logger';
import {RestlessFalconClient} from '../../lib/restlessFalcon/restlessFalconClient';
import {createRecurringSchedule} from '../../lib/shelly1pm/recurringSchedule';
import {
  deleteScheduleFavourite,
  listScheduleFavourites,
  saveScheduleFavourite,
  type ScheduleFavourite,
  type StoredScheduleFavourite,
} from '../../lib/shelly1pm/scheduleFavourites';
import type {Shelly1PMClient} from '../../lib/shelly1pm/shelly1PMClient';
import type {Shelly1PMDeviceName} from '../../lib/shelly1pm/types/shelly1PMDeviceName';
import type {Shelly1PMRelaySettingsResponse} from '../../lib/shelly1pm/validation/shelly1PMRelaySettingsResponse';
import {Button} from '../ui/button';
import {Input} from '../ui/input';
import {Label} from '../ui/label';

type CurrentSchedule =
  | {kind: 'recurring'; time: string; days: number[]; turnOn: boolean}
  | {kind: 'oneTime'; time: string; turnOn: boolean};

interface Props {
  deviceName: Shelly1PMDeviceName;
  client: Shelly1PMClient;
  settings: Shelly1PMRelaySettingsResponse | undefined;
  onSettingsChange: (settings: Shelly1PMRelaySettingsResponse) => void;
  refreshOneTimeSchedules: () => Promise<void>;
  current: CurrentSchedule;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
}

export default function ShellyScheduleFavourites({
  deviceName,
  client,
  settings,
  onSettingsChange,
  refreshOneTimeSchedules,
  current,
  busy,
  onBusyChange,
}: Props) {
  const stateClient = useMemo(() => new RestlessFalconClient(backendUrl), []);
  const [favourites, setFavourites] = useState<StoredScheduleFavourite[] | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [name, setName] = useState('');
  const [dates, setDates] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const running = useRef(false);
  const loadVersion = useRef(0);

  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    setListLoading(true);
    setFavourites(null);
    try {
      const saved = await listScheduleFavourites(stateClient, deviceName);
      if (version === loadVersion.current) {
        setFavourites(saved);
        setError(null);
      }
    } catch (e) {
      if (version === loadVersion.current) {
        devLog('Failed to load schedule favourites', e);
        setError('Failed to load schedule favourites. Please retry.');
      }
    } finally {
      if (version === loadVersion.current) setListLoading(false);
    }
  }, [deviceName, stateClient]);

  useEffect(() => {
    const versionRef = loadVersion;
    void load();
    return () => {
      versionRef.current++;
    };
  }, [load]);

  const mutate = async (action: () => Promise<void>, failure: string) => {
    if (busy || running.current) return;
    running.current = true;
    onBusyChange(true);
    setError(null);
    setMessage(null);
    try {
      await action();
    } catch (e) {
      devLog(failure, e);
      setError(e instanceof Error ? `${failure}: ${e.message}` : failure);
    } finally {
      running.current = false;
      onBusyChange(false);
    }
  };

  const save = () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Enter a name for the favourite.');
      return;
    }
    let favourite: ScheduleFavourite;
    if (current.kind === 'recurring') {
      try {
        favourite = {
          version: 1,
          name: trimmedName,
          kind: 'recurring',
          schedule: createRecurringSchedule(current.time, current.days, current.turnOn),
        };
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Invalid schedule');
        return;
      }
    } else {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(current.time)) {
        setError('Select a valid time for the favourite.');
        return;
      }
      favourite = {version: 1, name: trimmedName, kind: 'oneTime', time: current.time, turnOn: current.turnOn};
    }

    void mutate(async () => {
      const key = crypto.randomUUID();
      await saveScheduleFavourite(stateClient, deviceName, key, favourite);
      setFavourites((previous) => previous === null ? null : [...previous, {key, favourite}]);
      setName('');
      setMessage('Favourite saved. It has not been enabled.');
    }, 'Failed to save favourite');
  };

  const toggleRecurring = (favourite: Extract<ScheduleFavourite, {kind: 'recurring'}>, active: boolean) => {
    void mutate(async () => {
      if (active) {
        onSettingsChange(await client.removeRelaySchedule(deviceName, favourite.schedule));
        setMessage('Favourite disabled.');
      } else {
        const result = await client.createSchedule(deviceName, {oneTime: false, schedule: favourite.schedule});
        if (result.kind !== 'recurring') throw new Error('Unexpected schedule response');
        onSettingsChange(result.settings);
        setMessage('Favourite enabled.');
      }
    }, active ? 'Failed to disable favourite' : 'Failed to enable favourite');
  };

  const scheduleOneTime = (item: StoredScheduleFavourite & {favourite: Extract<ScheduleFavourite, {kind: 'oneTime'}>}) => {
    const date = dates[item.key];
    if (!date) {
      setError('Select a date for the one-time favourite.');
      return;
    }
    const executeAt = new Date(`${date}T${item.favourite.time}`);
    if (
      Number.isNaN(executeAt.getTime()) ||
      executeAt.getTime() <= Date.now() ||
      executeAt.getHours() !== Number(item.favourite.time.slice(0, 2)) ||
      executeAt.getMinutes() !== Number(item.favourite.time.slice(3, 5))
    ) {
      setError('Select a valid future date and time for the favourite.');
      return;
    }
    void mutate(async () => {
      await client.createSchedule(deviceName, {
        oneTime: true,
        executeAt: executeAt.toISOString(),
        turnOn: item.favourite.turnOn,
      });
      setDates((previous) => ({...previous, [item.key]: ''}));
      setMessage('One-time action scheduled.');
      await refreshOneTimeSchedules();
    }, 'Failed to schedule favourite');
  };

  const remove = (item: StoredScheduleFavourite) => {
    void mutate(async () => {
      await deleteScheduleFavourite(stateClient, deviceName, item.key);
      setFavourites((previous) => previous?.filter(({key}) => key !== item.key) ?? null);
      setMessage('Favourite deleted. Existing schedules were not changed.');
    }, 'Failed to delete favourite');
  };

  const nameId = `shelly1pm-${deviceName}-favourite-name`;
  return (
    <div className="border-t pt-3 space-y-3">
      <h3 className="text-sm font-medium">Favourite schedules</h3>
      <p className="text-xs text-muted-foreground">
        Save the selected time and action{current.kind === 'recurring' ? ' and days' : ''} without enabling them.
        One-time favourites need a date when scheduled.
      </p>
      <div className="space-y-2">
        <Label htmlFor={nameId}>Favourite name</Label>
        <Input id={nameId} value={name} onChange={(event) => setName(event.target.value)} disabled={busy} />
        <Button type="button" variant="outline" onClick={save} disabled={busy || listLoading || favourites === null}>
          Save as favourite
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
      {listLoading ? (
        <p className="text-sm text-muted-foreground">Loading favourites...</p>
      ) : favourites === null ? (
        <Button type="button" variant="outline" onClick={() => void load()} disabled={busy}>Retry</Button>
      ) : favourites.length === 0 ? (
        <p className="text-sm text-muted-foreground">No saved favourites</p>
      ) : (
        <ul className="space-y-3">
          {favourites.map((item) => {
            const favourite = item.favourite;
            const active = favourite.kind === 'recurring' && (settings?.schedule_rules?.includes(favourite.schedule) ?? false);
            return (
              <li key={item.key} className="space-y-2 rounded-md border p-3">
                <p className="text-sm font-medium">{favourite.name}</p>
                <p className="text-xs text-muted-foreground">
                  {favourite.kind === 'recurring'
                    ? `Recurring: ${favourite.schedule}${active && !settings?.schedule ? ' (device schedules disabled)' : ''}`
                    : `One-time: ${favourite.time}, turn ${favourite.turnOn ? 'on' : 'off'}`}
                </p>
                {favourite.kind === 'recurring' ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy || !settings}
                    onClick={() => toggleRecurring(favourite, active)}
                  >
                    {active ? 'Disable' : 'Enable'}
                  </Button>
                ) : (
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="space-y-1">
                      <Label htmlFor={`favourite-date-${item.key}`}>Local date</Label>
                      <Input
                        id={`favourite-date-${item.key}`}
                        type="date"
                        value={dates[item.key] ?? ''}
                        onChange={(event) => setDates((previous) => ({...previous, [item.key]: event.target.value}))}
                        disabled={busy}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy || !dates[item.key]}
                      onClick={() => scheduleOneTime({key: item.key, favourite})}
                    >
                      Schedule
                    </Button>
                  </div>
                )}
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => remove(item)}>
                  Delete favourite
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
