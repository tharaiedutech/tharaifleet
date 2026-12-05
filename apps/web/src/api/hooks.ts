import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';

export interface Option {
  value: string;
  label: string;
  extra?: string;
  siteId?: string;
}
export interface ListResult<T = any> {
  rows: T[];
  total: number;
  page: number;
  limit: number;
}

const clean = (p: Record<string, unknown>) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== '' && v !== null));

export function useList<T = any>(resource: string, params: Record<string, unknown>, enabled = true) {
  return useQuery({
    queryKey: ['list', resource, clean(params)],
    queryFn: async () => (await api.get<ListResult<T>>(`/r/${resource}`, { params: clean(params) })).data,
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useKpis(resource: string, params: Record<string, unknown>, enabled = true) {
  return useQuery({
    queryKey: ['kpis', resource, clean(params)],
    queryFn: async () => (await api.get<Record<string, number>>(`/r/${resource}/kpis`, { params: clean(params) })).data,
    enabled,
  });
}

export function useRecord<T = any>(resource: string, id?: string) {
  return useQuery({
    queryKey: ['record', resource, id],
    queryFn: async () => (await api.get<T>(`/r/${resource}/${id}`)).data,
    enabled: !!id,
  });
}

/** id/label options for a resource (cached 5 min) */
export function useLookup(resource: string | undefined, params: Record<string, unknown> = {}) {
  return useQuery({
    queryKey: ['lookup', resource, clean(params)],
    queryFn: async () => (await api.get<Option[]>(`/r/${resource}/lookup`, { params: clean(params) })).data,
    enabled: !!resource,
    staleTime: 5 * 60_000,
  });
}

/** MasterValue dropdowns for several groups */
export function useMasterOptions(groups: string[]) {
  const key = [...new Set(groups)].sort().join(',');
  return useQuery({
    queryKey: ['master', key],
    queryFn: async () => (await api.get<Record<string, Option[]>>('/meta/options', { params: { groups: key } })).data,
    enabled: key.length > 0,
    staleTime: 5 * 60_000,
  });
}

/** Invalidate everything about a resource after a write */
export function useInvalidate() {
  const qc = useQueryClient();
  return (resource: string) => {
    qc.invalidateQueries({ queryKey: ['list', resource] });
    qc.invalidateQueries({ queryKey: ['kpis', resource] });
    qc.invalidateQueries({ queryKey: ['record', resource] });
    qc.invalidateQueries({ queryKey: ['lookup', resource] });
  };
}

export function useSave(resource: string) {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, data }: { id?: string; data: Record<string, unknown> }) =>
      (id ? await api.patch(`/r/${resource}/${id}`, data) : await api.post(`/r/${resource}`, data)).data,
    onSuccess: () => inv(resource),
  });
}
