/** @jsxImportSource solid-js */
import { Index, Show } from 'solid-js';
import type { Ref, Requirement, Role } from '../workspace/traction-contract.ts';
import type { Binding, Draft, Equipment } from './document.ts';

function Reference(props: {
  name: string;
  value: Ref;
  change: (r: Ref) => void;
}) {
  return (
    <div class="ref">
      <label>
        {props.name} ID
        <input
          value={props.value.id}
          onInput={(e) =>
            props.change({ ...props.value, id: e.currentTarget.value })
          }
        />
      </label>
      <label>
        Version
        <input
          type="number"
          min="1"
          max="4294967295"
          aria-label={props.name + ' version'}
          value={props.value.version || ''}
          onInput={(e) =>
            props.change({
              ...props.value,
              version: e.currentTarget.valueAsNumber,
            })
          }
        />
      </label>
    </div>
  );
}
function Presence(props: {
  name: string;
  required: boolean;
  change: (v: boolean) => void;
}) {
  return (
    <label>
      Presence
      <select
        aria-label={props.name + ' presence'}
        value={props.required ? 'required' : 'optional'}
        onChange={(e) => props.change(e.currentTarget.value === 'required')}
      >
        <option value="required">Required</option>
        <option value="optional">Optional</option>
      </select>
    </label>
  );
}
export function SignalFields(props: {
  panel: Binding;
  title: string;
  locked: boolean;
  change: (p: Binding) => void;
}) {
  const update = (patch: Partial<Binding>) =>
    props.change({ ...props.panel, ...patch });
  return (
    <fieldset class="signal-fields" disabled={props.locked}>
      <Reference
        name={props.title + ' property'}
        value={{ id: props.panel.property_id, version: props.panel.version }}
        change={(r) => update({ property_id: r.id, version: r.version })}
      />
      <div class="pair">
        <label>
          Kind
          <select
            aria-label={props.title + ' kind'}
            value={props.panel.kind ?? ''}
            onChange={(e) =>
              update({ kind: e.currentTarget.value as Requirement['kind'] })
            }
          >
            <option disabled value="">
              Choose kind
            </option>
            <option value="integer">Integer</option>
            <option value="decimal">Decimal</option>
            <option value="boolean">Boolean</option>
            <option value="text">Text</option>
          </select>
        </label>
        <label>
          Unit
          <input
            aria-label={props.title + ' unit'}
            placeholder="Unitless"
            value={props.panel.unit ?? ''}
            onInput={(e) => update({ unit: e.currentTarget.value })}
          />
        </label>
      </div>
      <Presence
        name={props.title}
        required={!!props.panel.required}
        change={(required) => update({ required })}
      />
    </fieldset>
  );
}

export function EquipmentFields(props: { draft: Draft }) {
  const d = props.draft;
  const group = () => d.equipment() as Equipment;
  const roles = () => group().roles;
  const update = (patch: Partial<Equipment>) =>
    d.update({ ...group(), ...patch });
  function change(i: number, role?: Role) {
    const next = roles().slice();
    if (role) next.splice(i, 1, role);
    else next.splice(i, 1);
    update({ roles: next });
  }
  function move(i: number, to: number) {
    const next = roles().slice();
    const [item] = next.splice(i, 1);
    if (!item || to < 0 || to > next.length) return;
    next.splice(to, 0, item);
    update({ roles: next });
  }
  return (
    <fieldset class="requirements" disabled={d.locked()}>
      <legend>Equipment template</legend>
      <p>
        Repeat the panel group in position order. Each position uses an outgoing
        relationship type. Missing optional sensors show an absence message.
      </p>
      <div class="types">
        <Reference
          name="Root type"
          value={group().root_type}
          change={(root_type) => update({ root_type })}
        />
        <Reference
          name="Component type"
          value={group().component_type}
          change={(component_type) => update({ component_type })}
        />
      </div>
      <div class="positions">
        <Index each={roles()}>
          {(role, i) => {
            const name = 'Position ' + (i + 1);
            return (
              <div class="role-fields">
                <Reference
                  name={name}
                  value={role()}
                  change={(ref) => change(i, { ...role(), ...ref })}
                />
                <div class="role-actions">
                  <Presence
                    name={name}
                    required={role().required}
                    change={(required) => change(i, { ...role(), required })}
                  />
                  <button
                    type="button"
                    aria-label={name + ' earlier'}
                    disabled={!i}
                    onClick={() => move(i, i - 1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={name + ' later'}
                    disabled={i === roles().length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    aria-label={'Remove ' + name}
                    disabled={roles().length === 1}
                    onClick={() => change(i)}
                  >
                    ×
                  </button>
                </div>
              </div>
            );
          }}
        </Index>
      </div>
      <div class="row">
        <button
          type="button"
          disabled={roles().length >= 8}
          onClick={() =>
            change(roles().length, { id: '', version: 1, required: false })
          }
        >
          Add position
        </button>
        <button
          type="button"
          disabled={d.panels().length >= 20}
          onClick={() =>
            d.add({
              label: 'New sensor',
              property_id: '',
              version: 1,
              unit: '',
              required: true,
              width: 'standard',
            })
          }
        >
          Add sensor
        </button>
        <span>{roles().length * d.panels().length} / 80 expanded panels</span>
        <Show when={!d.locked()}>
          <button
            type="button"
            onClick={() => {
              if (
                confirm(
                  'Remove position and sensor requirements from this draft? Labels and widths will be kept.',
                )
              )
                d.simple();
            }}
          >
            Return to asset layout
          </button>
        </Show>
      </div>
    </fieldset>
  );
}
