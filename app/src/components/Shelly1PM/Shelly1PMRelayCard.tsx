import {FormEvent, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {HugeiconsIcon, type IconSvgElement} from '@hugeicons/react';
import {Delete02Icon} from '@hugeicons/core-free-icons';
import {backendUrl} from '../../config/config';
import {Shelly1PMClient} from '../../lib/shelly1pm/shelly1PMClient';
import {createRecurringSchedule, weekdays} from '../../lib/shelly1pm/recurringSchedule';
import {Shelly1PMDeviceName} from '../../lib/shelly1pm/types/shelly1PMDeviceName';
import type {Shelly1PMDevice} from '../../lib/shelly1pm/validation/shelly1PMDevice';
import type {Shelly1PMRelaySettingsResponse} from '../../lib/shelly1pm/validation/shelly1PMRelaySettingsResponse';
import type {Shelly1PMOneTimeSchedule} from '../../lib/shelly1pm/validation/shelly1PMOneTimeSchedule';
import {devLog} from '../../lib/logger';
import {Badge} from '../ui/badge';
import {Button} from '../ui/button';
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '../ui/card';
import {Checkbox} from '../ui/checkbox';
import {Input} from '../ui/input';
import {Label} from '../ui/label';
import ShellyScheduleFavourites from './ShellyScheduleFavourites';

interface Shelly1PMRelayCardProps {
  deviceName: Shelly1PMDeviceName;
  title: string;
  icon: IconSvgElement;
  onIconClassName?: string;
}

interface TimeSelection {
  hour: string;
  minute: string;
}

const hours = Array.from({length: 24}, (_, hour) => String(hour).padStart(2, '0'));
const minutes = Array.from({length: 60}, (_, minute) => String(minute).padStart(2, '0'));

function TimeSelect({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: TimeSelection;
  onChange: (value: TimeSelection) => void;
  disabled: boolean;
}) {
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-sm font-medium">Time (24-hour)</legend>
      <div className="flex gap-2">
        <div className="flex-1 space-y-1">
          <Label htmlFor={`${id}-hour`}>Hour</Label>
          <select
            id={`${id}-hour`}
            className="h-9 w-full rounded-md border border-input bg-transparent px-2.5 text-sm"
            value={value.hour}
            onChange={(event) => onChange({...value, hour: event.target.value})}
            required
          >
            <option value="">Hour</option>
            {hours.map((hour) => <option key={hour} value={hour}>{hour}</option>)}
          </select>
        </div>
        <div className="flex-1 space-y-1">
          <Label htmlFor={`${id}-minute`}>Minute</Label>
          <select
            id={`${id}-minute`}
            className="h-9 w-full rounded-md border border-input bg-transparent px-2.5 text-sm"
            value={value.minute}
            onChange={(event) => onChange({...value, minute: event.target.value})}
            required
          >
            <option value="">Minute</option>
            {minutes.map((minute) => <option key={minute} value={minute}>{minute}</option>)}
          </select>
        </div>
      </div>
    </fieldset>
  );
}

export default function Shelly1PMRelayCard({
  deviceName,
  title,
  icon,
  onIconClassName = 'text-yellow-400',
}: Shelly1PMRelayCardProps) {
  const client = useMemo(() => new Shelly1PMClient(backendUrl), []);
  const [device, setDevice] = useState<Shelly1PMDevice | undefined>(undefined);
  const [settings, setSettings] = useState<Shelly1PMRelaySettingsResponse | undefined>(undefined);
  const [scheduleTime, setScheduleTime] = useState<TimeSelection>({hour: '', minute: ''});
  const [scheduleDays, setScheduleDays] = useState<number[]>([]);
  const [scheduleTurnOn, setScheduleTurnOn] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scheduleMode, setScheduleMode] = useState<'recurring' | 'oneTime'>('recurring');
  const [oneTimeDate, setOneTimeDate] = useState('');
  const [oneTimeTime, setOneTimeTime] = useState<TimeSelection>({hour: '', minute: ''});
  const [oneTimeTurnOn, setOneTimeTurnOn] = useState(true);
  const [oneTimeSchedules, setOneTimeSchedules] = useState<Shelly1PMOneTimeSchedule[]>([]);
  const [oneTimeLoading, setOneTimeLoading] = useState(true);
  const [oneTimeError, setOneTimeError] = useState<string | null>(null);
  const [oneTimeMutating, setOneTimeMutating] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const oneTimeFetchInFlight = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const [devices, relaySettings] = await Promise.all([
        client.getDevices(),
        client.getRelaySettings(deviceName),
      ]);
      setDevice(devices.find((d) => d.name === deviceName));
      setSettings(relaySettings);
      setError(null);
    } catch (e) {
      devLog(`Failed to fetch ${title} state`, e);
      setError(`Failed to load ${title} state`);
    }
  }, [client, deviceName, title]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const refreshOneTimeSchedules = useCallback(async () => {
    if (oneTimeFetchInFlight.current) return;
    oneTimeFetchInFlight.current = true;
    setOneTimeLoading(true);
    try {
      const schedules = await client.getOneTimeSchedules(deviceName);
      setOneTimeSchedules(
        [...schedules].sort(
          (a, b) => new Date(a.executeAt).getTime() - new Date(b.executeAt).getTime()
        )
      );
      setOneTimeError(null);
    } catch (e) {
      devLog(`Failed to fetch ${title} one-time schedules`, e);
      setOneTimeError(`Failed to load one-time actions for ${title}`);
    } finally {
      oneTimeFetchInFlight.current = false;
      setOneTimeLoading(false);
    }
  }, [client, deviceName, title]);

  useEffect(() => {
    void refreshOneTimeSchedules();
  }, [refreshOneTimeSchedules]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      void refreshOneTimeSchedules();
    }, 15_000);
    const handleFocus = () => {
      void refreshOneTimeSchedules();
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [refreshOneTimeSchedules]);

  const runAction = async (action: () => Promise<unknown>, errorMessage: string) => {
    setLoading(true);
    try {
      await action();
      setError(null);
    } catch (e) {
      devLog(errorMessage, e);
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const setRelay = (turnOn: boolean) =>
    runAction(async () => {
      await client.setRelay(deviceName, turnOn);
      await refresh();
    }, `Failed to turn ${title} ${turnOn ? 'on' : 'off'}`);

  const addSchedule = (event: FormEvent) => {
    event.preventDefault();
    if (scheduleMode === 'recurring') {
      let schedule: string;
      try {
        schedule = createRecurringSchedule(`${scheduleTime.hour}:${scheduleTime.minute}`, scheduleDays, scheduleTurnOn);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Invalid schedule');
        return;
      }
      void runAction(async () => {
        const response = await client.createSchedule(deviceName, {oneTime: false, schedule});
        if (response.kind === 'recurring') {
          setSettings(response.settings);
          setScheduleTime({hour: '', minute: ''});
        }
      }, 'Failed to add schedule');
      return;
    }

    if (!oneTimeDate || !oneTimeTime.hour || !oneTimeTime.minute) {
      setOneTimeError('Select a future local date and time');
      return;
    }

    const executeAt = new Date(`${oneTimeDate}T${oneTimeTime.hour}:${oneTimeTime.minute}`);
    if (Number.isNaN(executeAt.getTime()) || executeAt.getTime() <= Date.now()) {
      setOneTimeError('Select a valid future date and time');
      return;
    }

    if (oneTimeMutating) return;
    setOneTimeMutating(true);
    setOneTimeError(null);
    void (async () => {
      try {
        const response = await client.createSchedule(deviceName, {
          oneTime: true,
          executeAt: executeAt.toISOString(),
          turnOn: oneTimeTurnOn,
        });
        if (response.kind === 'oneTime') {
          setOneTimeSchedules((current) =>
            [...current, response.schedule].sort(
              (a, b) => new Date(a.executeAt).getTime() - new Date(b.executeAt).getTime()
            )
          );
          setOneTimeDate('');
          setOneTimeTime({hour: '', minute: ''});
        }
      } catch (e) {
        devLog(`Failed to create one-time action for ${title}`, e);
        setOneTimeError(e instanceof Error ? e.message : 'Failed to create one-time action');
      } finally {
        setOneTimeMutating(false);
        await refreshOneTimeSchedules();
      }
    })();
  };

  const removeSchedule = (schedule: string) =>
    runAction(async () => {
      setSettings(await client.removeRelaySchedule(deviceName, schedule));
    }, 'Failed to remove schedule');

  const cancelOneTimeSchedule = async (scheduleId: string) => {
    if (oneTimeMutating) return;
    setOneTimeMutating(true);
    setCancellingId(scheduleId);
    try {
      await client.cancelOneTimeSchedule(deviceName, scheduleId);
      setOneTimeError(null);
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      if (message.includes('status: 404')) {
        setOneTimeError('This action was already completed or removed.');
      } else {
        devLog(`Failed to cancel ${title} one-time schedule`, e);
        setOneTimeError('Failed to cancel one-time action');
      }
    } finally {
      setCancellingId(null);
      setOneTimeMutating(false);
      await refreshOneTimeSchedules();
    }
  };

  const isOn = device?.relayStatus ?? settings?.ison;
  const scheduleRules = settings?.schedule_rules ?? [];
  const scheduleInputId = `shelly1pm-${deviceName}-schedule-time`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HugeiconsIcon icon={icon} className={`h-5 w-5 ${isOn ? onIconClassName : 'text-muted-foreground'}`} />
          {title}
        </CardTitle>
        <CardDescription>{device?.ipAddress ?? '—'}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="rounded-lg border p-4 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">Relay</span>
              <Badge variant={isOn === undefined ? 'secondary' : isOn ? 'default' : 'destructive'}>
                {isOn === undefined ? 'Unknown' : isOn ? 'On' : 'Off'}
              </Badge>
            </div>
            <div className="text-right">
              <span className="text-xs text-muted-foreground">Reported power</span>
              <p className="text-sm font-medium">{device?.powerConsumption ?? '—'} W</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void setRelay(true)} disabled={loading || isOn === true}>
              <HugeiconsIcon icon={icon} className="mr-2 h-4 w-4" />
              Turn on
            </Button>
            <Button variant="outline" onClick={() => void setRelay(false)} disabled={loading || isOn === false}>
              Turn off
            </Button>
          </div>
        </div>

        <div className="rounded-lg border p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">Schedules</span>
            <Badge variant={settings?.schedule ? 'default' : 'secondary'}>
              {settings?.schedule ? 'Enabled' : 'Disabled'}
            </Badge>
          </div>

          <div className="space-y-2">
            <Label htmlFor={`shelly1pm-${deviceName}-mode`}>Schedule mode</Label>
            <select
              id={`shelly1pm-${deviceName}-mode`}
              className="h-9 w-full rounded-md border border-input bg-transparent px-2.5 text-sm"
              value={scheduleMode}
              onChange={(event) => {
                setScheduleMode(event.target.value === 'oneTime' ? 'oneTime' : 'recurring');
                setOneTimeError(null);
              }}
              disabled={loading || oneTimeMutating}
            >
              <option value="recurring">Recurring / Until removed</option>
              <option value="oneTime">One-time</option>
            </select>
          </div>

          {scheduleMode === 'recurring' ? (
            <>
              {scheduleRules.length > 0 ? (
                <ul className="space-y-1">
                  {scheduleRules.map((rule) => (
                    <li key={rule} className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-mono">{rule}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove schedule ${rule}`}
                        onClick={() => void removeSchedule(rule)}
                        disabled={loading}
                      >
                        <HugeiconsIcon icon={Delete02Icon} className="h-4 w-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No schedules</p>
              )}

              <form onSubmit={addSchedule} className="space-y-3">
                <div className="space-y-2">
                  <TimeSelect
                    id={scheduleInputId}
                    value={scheduleTime}
                    onChange={setScheduleTime}
                    disabled={loading}
                  />
                  <p className="text-xs text-muted-foreground">Uses the device's local time.</p>
                </div>
                <fieldset className="space-y-2" disabled={loading}>
                  <legend className="text-sm font-medium">Days</legend>
                  <div className="flex flex-wrap gap-x-4 gap-y-3">
                    {weekdays.map((day, index) => {
                      const id = `shelly1pm-${deviceName}-day-${index}`;
                      return (
                        <div key={day} className="flex items-center gap-2">
                          <Checkbox
                            id={id}
                            checked={scheduleDays.includes(index)}
                            onCheckedChange={(checked) =>
                              setScheduleDays((current) =>
                                checked === true
                                  ? [...current, index]
                                  : current.filter((selected) => selected !== index)
                              )
                            }
                          />
                          <Label htmlFor={id}>{day}</Label>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground">Select at least one day.</p>
                </fieldset>
                <div className="space-y-2">
                  <Label htmlFor={`shelly1pm-${deviceName}-recurring-action`}>Action</Label>
                  <select
                    id={`shelly1pm-${deviceName}-recurring-action`}
                    className="h-9 w-full rounded-md border border-input bg-transparent px-2.5 text-sm"
                    value={scheduleTurnOn ? 'on' : 'off'}
                    onChange={(event) => setScheduleTurnOn(event.target.value === 'on')}
                    disabled={loading}
                  >
                    <option value="on">Turn on</option>
                    <option value="off">Turn off</option>
                  </select>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    disabled={loading || !scheduleTime.hour || !scheduleTime.minute || scheduleDays.length === 0}
                  >
                    Add schedule
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    aria-label="Clear recurring schedule form"
                    disabled={loading}
                    onClick={() => {
                      setScheduleTime({hour: '', minute: ''});
                      setScheduleDays([]);
                      setScheduleTurnOn(true);
                    }}
                  >
                    Clear
                  </Button>
                </div>
              </form>
            </>
          ) : (
            <form onSubmit={addSchedule} className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor={`shelly1pm-${deviceName}-execute-at`}>Local date</Label>
                <Input
                  id={`shelly1pm-${deviceName}-execute-at`}
                  type="date"
                  value={oneTimeDate}
                  onChange={(event) => setOneTimeDate(event.target.value)}
                  disabled={oneTimeMutating || loading}
                  required
                />
                <TimeSelect
                  id={`shelly1pm-${deviceName}-one-time`}
                  value={oneTimeTime}
                  onChange={setOneTimeTime}
                  disabled={oneTimeMutating || loading}
                />
                <p className="text-xs text-muted-foreground">
                  Your local timezone ({Intl.DateTimeFormat().resolvedOptions().timeZone})
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor={`shelly1pm-${deviceName}-action`}>Action</Label>
                <select
                  id={`shelly1pm-${deviceName}-action`}
                  className="h-9 w-full rounded-md border border-input bg-transparent px-2.5 text-sm"
                  value={oneTimeTurnOn ? 'on' : 'off'}
                  onChange={(event) => setOneTimeTurnOn(event.target.value === 'on')}
                  disabled={oneTimeMutating || loading}
                >
                  <option value="on">Turn on</option>
                  <option value="off">Turn off</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  disabled={loading || oneTimeMutating || !oneTimeDate || !oneTimeTime.hour || !oneTimeTime.minute}
                >
                  {oneTimeMutating ? 'Creating...' : 'Create one-time action'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  aria-label="Clear one-time schedule form"
                  disabled={loading || oneTimeMutating}
                  onClick={() => {
                    setOneTimeDate('');
                    setOneTimeTime({hour: '', minute: ''});
                    setOneTimeTurnOn(true);
                  }}
                >
                  Clear
                </Button>
              </div>
            </form>
          )}

          <ShellyScheduleFavourites
            deviceName={deviceName}
            client={client}
            settings={settings}
            onSettingsChange={setSettings}
            refreshOneTimeSchedules={refreshOneTimeSchedules}
            current={scheduleMode === 'recurring'
              ? {kind: 'recurring', time: `${scheduleTime.hour}:${scheduleTime.minute}`, days: scheduleDays, turnOn: scheduleTurnOn}
              : {kind: 'oneTime', time: `${oneTimeTime.hour}:${oneTimeTime.minute}`, turnOn: oneTimeTurnOn}}
            busy={loading || oneTimeMutating}
            onBusyChange={setLoading}
          />

          <div className="border-t pt-3 space-y-2">
            <span className="text-sm font-medium">One-time actions</span>
            {oneTimeLoading && oneTimeSchedules.length === 0 ? (
              <p className="text-sm text-muted-foreground">Loading one-time actions...</p>
            ) : oneTimeError ? (
              <p className="text-sm text-destructive">{oneTimeError}</p>
            ) : oneTimeSchedules.length === 0 ? (
              <p className="text-sm text-muted-foreground">No pending one-time actions</p>
            ) : (
              <ul className="space-y-2">
                {oneTimeSchedules.map((schedule) => {
                  const execution = new Date(schedule.executeAt);
                  const status = schedule.executedAt
                    ? 'Confirmed; cleanup pending'
                    : execution.getTime() <= Date.now()
                      ? 'Overdue; execution pending'
                      : 'Waiting';
                  return (
                    <li key={schedule.id} className="flex items-center justify-between gap-3 rounded-md border p-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">
                          {schedule.turnOn ? 'Turn on' : 'Turn off'} —{' '}
                          {execution.toLocaleString(undefined, {dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23'})}
                        </p>
                        <p className="text-xs text-muted-foreground">{status}</p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={oneTimeMutating}
                        onClick={() => void cancelOneTimeSchedule(schedule.id)}
                      >
                        {cancellingId === schedule.id ? 'Cancelling...' : 'Cancel'}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
