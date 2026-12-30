/** @jsxImportSource solid-js */
import {
  createContext,
  createSignal,
  type ParentProps,
  Show,
  useContext,
} from 'solid-js';
import { zoned } from './display.ts';
import { instant } from './traction-contract.ts';

function settings() {
  const [unit, setUnit] = createSignal('source');
  const [zone, setZone] = createSignal('UTC');
  return { unit, setUnit, zone, setZone };
}
const Preferences = createContext<ReturnType<typeof settings>>();
export function Presentation(props: ParentProps) {
  return (
    <Preferences.Provider value={settings()}>
      {props.children}
    </Preferences.Provider>
  );
}
export function useDisplayUnit() {
  return useContext(Preferences)?.unit ?? (() => 'source');
}
export function DisplayControls() {
  const prefs = useContext(Preferences);
  if (!prefs) return;
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return (
    <details class="preferences">
      <summary>Display</summary>
      <div>
        <label>
          Temperature unit
          <select
            value={prefs.unit()}
            onChange={(e) => prefs.setUnit(e.currentTarget.value)}
          >
            <option value="source">Source unit</option>
            <option value="°C">Celsius (°C)</option>
            <option value="°F">Fahrenheit (°F)</option>
          </select>
        </label>
        <label>
          Reading time zone
          <select
            onChange={(e) =>
              prefs.setZone(e.currentTarget.value === 'local' ? local : 'UTC')
            }
          >
            <option value="UTC">UTC</option>
            <option value="local">Local · {local}</option>
          </select>
        </label>
        <small>
          Current readings only. History and thresholds use source units. Time
          ranges use UTC.
        </small>
      </div>
    </details>
  );
}
export function ReadingTime(props: { ms: string }) {
  const prefs = useContext(Preferences);
  return (
    <>
      <Show when={zoned(props.ms, prefs?.zone() ?? 'UTC')}>
        {(value) => (
          <>
            {value()}
            <br />
          </>
        )}
      </Show>
      {instant(props.ms)}
    </>
  );
}
