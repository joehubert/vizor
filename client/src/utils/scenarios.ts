import type { ScenarioSummary } from '../types/models';

export function scenarioUrl(id: string): string {
  return `/api/scenarios/${encodeURIComponent(id)}`;
}

/** The scenario's name, with its id added when another scenario has the same name. */
export function scenarioLabel(scenario: ScenarioSummary, all: ScenarioSummary[]): string {
  const isShared = all.some((s) => s.id !== scenario.id && s.name === scenario.name);
  return isShared ? `${scenario.name} (${scenario.id})` : scenario.name;
}

/** Same rule as the server: names must differ by more than case. */
export function isNameTaken(name: string, all: ScenarioSummary[]): boolean {
  const normalized = name.trim().toLowerCase();
  return all.some((s) => s.name.trim().toLowerCase() === normalized);
}
