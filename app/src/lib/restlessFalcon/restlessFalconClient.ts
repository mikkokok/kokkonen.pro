import {handleFetch} from '../fetchUtils';
import {ElectricityPrice, electricityPriceSchema} from '../heatHarmony/validation/pricesResponse';
import {z} from 'zod';

export const restlessFalconStateKeySchema = z.object({
  key: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const restlessFalconStateEntrySchema = restlessFalconStateKeySchema.extend({
  namespace: z.string().nullable(),
  value: z.string().nullable(),
});

export type RestlessFalconStateKey = z.infer<typeof restlessFalconStateKeySchema>;
export type RestlessFalconStateEntry = z.infer<typeof restlessFalconStateEntrySchema>;

export class RestlessFalconClient {
  private baseUrl: string;

  public constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  public async getElectricityPrices(days = 0): Promise<ElectricityPrice[]> {
    const params = new URLSearchParams({days: String(days)});
    const request = new Request(`${this.baseUrl}api/restlessfalcon/prices?${params.toString()}`, {method: 'GET'});
    const response = await handleFetch(request);
    return electricityPriceSchema.array().parse(await response.json());
  }

  public async getStateKeys(
    namespaceName: string,
    skip = 0,
    take = 100
  ): Promise<RestlessFalconStateKey[]> {
    if (!Number.isInteger(skip) || skip < 0) throw new Error('skip must be at least 0');
    if (!Number.isInteger(take) || take <= 0) throw new Error('take must be greater than 0');

    const namespace = encodeURIComponent(namespaceName);
    const params = new URLSearchParams({skip: String(skip), take: String(take)});
    const request = new Request(`${this.baseUrl}api/restlessfalcon/state/${namespace}?${params.toString()}`, {
      method: 'GET',
    });
    const response = await handleFetch(request);
    return restlessFalconStateKeySchema.array().parse(await response.json());
  }

  public async createStateEntry(
    namespaceName: string,
    key: string,
    value: string
  ): Promise<RestlessFalconStateEntry> {
    if (!key.trim()) throw new Error('State key is required');
    return await this.sendStateEntry(namespaceName, undefined, 'POST', {key, value});
  }

  public async getStateEntry(namespaceName: string, key: string): Promise<RestlessFalconStateEntry> {
    return await this.sendStateEntry(namespaceName, key, 'GET');
  }

  public async updateStateEntry(
    namespaceName: string,
    key: string,
    value: string
  ): Promise<RestlessFalconStateEntry> {
    return await this.sendStateEntry(namespaceName, key, 'PUT', {value});
  }

  public async deleteStateEntry(namespaceName: string, key: string): Promise<void> {
    const request = new Request(
      `${this.baseUrl}api/restlessfalcon/state/${encodeURIComponent(namespaceName)}/${encodeURIComponent(key)}`,
      {method: 'DELETE'}
    );
    await handleFetch(request);
  }

  private async sendStateEntry(
    namespaceName: string,
    key: string | undefined,
    method: 'GET' | 'POST' | 'PUT',
    body?: {key?: string; value: string}
  ): Promise<RestlessFalconStateEntry> {
    const suffix = key === undefined ? '' : `/${encodeURIComponent(key)}`;
    const request = new Request(
      `${this.baseUrl}api/restlessfalcon/state/${encodeURIComponent(namespaceName)}${suffix}`,
      {method, body: body === undefined ? undefined : JSON.stringify(body)}
    );
    const response = await handleFetch(request);
    return restlessFalconStateEntrySchema.parse(await response.json());
  }
}
