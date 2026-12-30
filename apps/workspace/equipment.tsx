/** @jsxImportSource solid-js */

import { createSignal, For, Show } from 'solid-js';
import { createCatalogue } from './catalogue.ts';
import type { Asset } from './contract.ts';
import { Traction } from './traction.tsx';
export function Catalogue(props: { end: number; expire: () => void }) {
  const c = createCatalogue(props.expire);
  const [picked, pick] = createSignal<Asset>();
  const canOpen = () => c.selected()?.actions.includes('dashboards.read');
  const current = () => {
    const asset = picked();
    return asset && canOpen() && c.list()?.assets.includes(asset)
      ? asset
      : undefined;
  };
  const allowed = () => c.selected()?.actions.includes('metadata.read');
  return (
    <section class="catalogue">
      <div class="row heading">
        <div>
          <span class="eyebrow">Operations workspace</span>
          <h1>Equipment</h1>
        </div>
        <div class="expiry">
          Session ends{' '}
          <time dateTime={new Date(props.end).toISOString()}>
            {new Date(props.end).toUTCString()}
          </time>
        </div>
      </div>
      <div class="box">
        <div class="row">
          <label for="tenants">Tenant</label>
          <select
            id="tenants"
            disabled={!c.page()?.tenants.length}
            onChange={(event) => c.select(event.currentTarget.value)}
          >
            <option value="" selected={!c.selected()}>
              Choose a tenant
            </option>
            <For each={c.page()?.tenants}>
              {(t) => (
                <option
                  value={t.tenant_id}
                  selected={c.selected()?.tenant_id === t.tenant_id}
                >
                  {t.tenant_id}
                </option>
              )}
            </For>
          </select>
          <button type="button" onClick={c.refreshTenants}>
            Refresh tenants
          </button>
          <Show when={c.position().tenants.length}>
            <button
              type="button"
              onClick={() => c.tenantPage(c.position().tenants.slice(0, -1))}
            >
              Previous tenants
            </button>
          </Show>
          <Show when={c.page()?.next_after}>
            {(after) => (
              <button
                type="button"
                onClick={() => c.tenantPage([...c.position().tenants, after()])}
              >
                Next tenants
              </button>
            )}
          </Show>
        </div>
        <Show when={c.tenantMessage()}>
          <p role="status">{c.tenantMessage()}</p>
        </Show>
        <Show when={c.selected()}>
          {(tenant) => (
            <div class="grants">
              <span>Current grants</span>
              <For each={tenant().actions}>{(a) => <code>{a}</code>}</For>
            </div>
          )}
        </Show>
      </div>
      <div class="box">
        <Show
          when={current()}
          keyed
          fallback={
            <>
              <Show
                when={c.selected()}
                fallback={
                  <p>Choose an assigned tenant to browse its equipment.</p>
                }
              >
                <div class="row">
                  <h2>{c.selected()?.tenant_id}</h2>
                  <Show
                    when={allowed()}
                    fallback={<p>Equipment access unavailable</p>}
                  >
                    <button type="button" onClick={c.refreshAssets}>
                      Refresh equipment
                    </button>
                  </Show>
                </div>
              </Show>
              <Show when={c.message()}>
                <p role="status">{c.message()}</p>
              </Show>
              <Show when={c.list()?.assets.length}>
                <table>
                  <caption>Registered equipment</caption>
                  <thead>
                    <tr>
                      <th scope="col">Name</th>
                      <th scope="col">Asset ID</th>
                      <th scope="col">Type</th>
                      <th scope="col">Version</th>
                      <Show when={canOpen()}>
                        <th scope="col">Dashboard</th>
                      </Show>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={c.list()?.assets}>
                      {(asset) => (
                        <tr>
                          <th scope="row">{asset.name}</th>
                          <td>{asset.id}</td>
                          <td>{asset.asset_type.id}</td>
                          <td>{asset.asset_type.version}</td>
                          <Show when={canOpen()}>
                            <td>
                              <button
                                class="traction-link"
                                type="button"
                                aria-label={`Open traction for ${asset.name}`}
                                onClick={() => pick(asset)}
                              >
                                Traction →
                              </button>
                            </td>
                          </Show>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </Show>
              <Show
                when={
                  c.list() &&
                  (c.position().assets.length || c.list()?.next_after)
                }
              >
                <nav class="row" aria-label="Equipment pages">
                  <Show when={c.position().assets.length}>
                    <button
                      type="button"
                      onClick={() =>
                        c.assetPage(c.position().assets.slice(0, -1))
                      }
                    >
                      Previous assets
                    </button>
                  </Show>
                  <Show when={c.list()?.next_after}>
                    {(after) => (
                      <button
                        type="button"
                        onClick={() =>
                          c.assetPage([...c.position().assets, after()])
                        }
                      >
                        Next assets
                      </button>
                    )}
                  </Show>
                </nav>
              </Show>
            </>
          }
        >
          {(asset) => (
            <Traction
              asset={asset}
              read={c.read}
              denied={c.denied}
              telemetry={
                c.selected()?.actions.includes('telemetry.read') ?? false
              }
              close={() => pick(undefined)}
            />
          )}
        </Show>
      </div>
    </section>
  );
}
